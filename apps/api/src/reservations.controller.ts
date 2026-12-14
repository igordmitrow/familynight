import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Headers,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UnauthorizedException,
} from "@nestjs/common";
import { Request } from "express";
import { GuestAuthService } from "./guest-auth.service.js";
import { DatabaseService } from "./database.service.js";
import {
  DiningTable,
  Guest,
  Reservation,
  ReservationStatus,
} from "./entities.js";
import { PushService } from "./push.controller.js";
import { guestCoupleMap } from "./couples.js";
import { GuestIdentityRecord, guestFullName, normalizeGuestIdentity, resolveGuestIdentity } from "./guest-identities.js";

function assertCouplesTogether(guestIds: string[], partnerByGuest: Map<string, string>) {
  const selected = new Set(guestIds);
  for (const [guestId, partnerId] of partnerByGuest) {
    if (selected.has(guestId) !== selected.has(partnerId)) {
      throw new BadRequestException("Бронюйте пару разом: додайте обох гостей до одного столу.");
    }
  }
}

async function resolveReservationGuests(db: DatabaseService, identifiers: string[]) {
  const guests = await db.repo(Guest).find({ select: { id: true, login: true, displayName: true, familyName: true } }) as GuestIdentityRecord[];
  const resolved = identifiers.map((identifier) => resolveGuestIdentity(guests, identifier));
  if (resolved.some((guest) => !guest)) throw new BadRequestException("Оберіть гостя за логіном або зареєстрованим ім’ям та прізвищем.");
  const unique = resolved as GuestIdentityRecord[];
  if (new Set(unique.map((guest) => guest.id)).size !== unique.length) throw new BadRequestException("Оберіть різних гостей для кожного місця.");
  return { guests: unique, names: unique.map(guestFullName) };
}

const ACTIVE = [ReservationStatus.PENDING, ReservationStatus.CONFIRMED];
function isReservationConflict(error: unknown) {
  const code = (error as { code?: string })?.code;
  return code === "40001" || code === "40P01" || code === "23P01";
}
function validGuestNames(names: unknown, guests: number): names is string[] {
  return (
    Array.isArray(names) &&
    names.length === guests &&
    names.every(
      (name) =>
        typeof name === "string" &&
        name.trim().length > 0 &&
        name.trim().length <= 100,
    )
  );
}
function validSeatNumbers(seats: unknown, guests: number): seats is number[] {
  return (
    Array.isArray(seats) &&
    seats.length === guests &&
    new Set(seats).size === guests &&
    seats.every((seat) => Number.isInteger(seat) && seat >= 1 && seat <= 10)
  );
}
function takenSeatNumbers(
  bookings: Pick<Reservation, "guests" | "seatNumbers">[],
) {
  const taken = new Set<number>();
  for (const booking of bookings) {
    if (booking.seatNumbers?.length === booking.guests) {
      booking.seatNumbers.forEach((seat) => taken.add(seat));
      continue;
    }
    let assigned = 0;
    for (let seat = 1; seat <= 10 && assigned < booking.guests; seat++) {
      if (!taken.has(seat)) {
        taken.add(seat);
        assigned++;
      }
    }
  }
  return taken;
}

@Controller("reservations")
export class ReservationsController {
  constructor(
    private readonly auth: GuestAuthService,
    private readonly db: DatabaseService,
    private readonly push: PushService,
  ) {}
  @Get("guests") async guests(@Req() request: Request) {
    await this.auth.guestIdFromRequest(request);
    const records = await this.db.repo(Guest).find({ select: { id: true, login: true, displayName: true, familyName: true }, order: { displayName: "ASC", familyName: "ASC" } });
    const pairs = await guestCoupleMap(this.db);
    const namesById = new Map(records.map((guest) => [guest.id, guestFullName(guest)]));
    const couples = [...pairs].filter(([id, partnerId]) => id < partnerId).map(([id, partnerId]) => ({ firstName: namesById.get(id), secondName: namesById.get(partnerId) })).filter((pair): pair is { firstName: string; secondName: string } => Boolean(pair.firstName && pair.secondName));
    const people = records.map((guest) => ({ id: guest.id, login: guest.login, firstName: guest.displayName, familyName: guest.familyName, fullName: guestFullName(guest) }));
    return { people, couples };
  }
  @Get("availability") async availability(
    @Req() request: Request,
    @Query("reservationId") reservationId?: string,
  ) {
    const guestId = await this.auth.guestIdFromRequest(request);
    if (reservationId) {
      const ownReservation = await this.db
        .repo(Reservation)
        .findOneBy({ id: reservationId, guestId });
      if (!ownReservation || !ACTIVE.includes(ownReservation.status))
        throw new NotFoundException("Активне бронювання не знайдено.");
    }
    const bookingsQuery = this.db
      .repo(Reservation)
      .createQueryBuilder("r")
      .leftJoinAndSelect("r.guest", "guest")
      .where("r.status IN (:...active)", { active: ACTIVE });
    if (reservationId)
      bookingsQuery.andWhere("r.id != :reservationId", { reservationId });
    const [allTables, bookings] = await Promise.all([
      this.db
        .repo(DiningTable)
        .find({ where: { active: true }, order: { label: "ASC" } }),
      bookingsQuery.getMany(),
    ]);
    const tables = allTables.filter((table) =>
      /^Стіл (0[1-9]|1[0-8])$/.test(table.label),
    );
    return tables.map((table) => {
      const tableBookings = bookings.filter(
        (booking) => booking.tableId === table.id,
      );
      const occupants = new Map<
        number,
        { guestName: string; status: string; mine: boolean }
      >();
      for (const booking of tableBookings) {
        const names = booking.guestNames?.length
          ? booking.guestNames
          : [booking.guest.displayName];
        const seatNumbers =
          booking.seatNumbers?.length === booking.guests
            ? booking.seatNumbers
            : [];
        names.forEach((guestName, index) => {
          const seatNumber =
            seatNumbers[index] ??
            Array.from({ length: table.capacity }, (_, seat) => seat + 1).find(
              (seat) => !occupants.has(seat),
            );
          if (seatNumber && !occupants.has(seatNumber))
            occupants.set(seatNumber, {
              guestName,
              status: booking.status,
              mine: booking.guestId === guestId,
            });
        });
      }
      const occupiedSeats = Math.min(table.capacity, occupants.size);
      const seats = Array.from({ length: table.capacity }, (_, index) => ({
        number: index + 1,
        guestName: occupants.get(index + 1)?.guestName ?? null,
        status: occupants.get(index + 1)?.status ?? null,
        mine: occupants.get(index + 1)?.mine ?? false,
      }));
      return {
        id: table.id,
        label: table.label,
        capacity: table.capacity,
        occupiedSeats,
        freeSeats: Math.max(0, table.capacity - occupiedSeats),
        seats,
      };
    });
  }
  @Post() async create(
    @Req() request: Request,
    @Body()
    body: {
      tableId?: string;
      guests?: number;
      guestNames?: string[];
      seatNumbers?: number[];
      note?: string;
    },
  ) {
    const guestId = await this.auth.guestIdFromRequest(request);
    if (
      !body?.tableId ||
      !Number.isInteger(body.guests) ||
      body.guests! < 1 ||
      body.guests! > 10 ||
      !validGuestNames(body.guestNames, body.guests!) ||
      !validSeatNumbers(body.seatNumbers, body.guests!) ||
      (body.note?.length ?? 0) > 500
    )
      throw new BadRequestException(
        "Вкажіть стіл, імена гостей та окреме місце для кожного.",
      );
    const selectedGuests = await resolveReservationGuests(this.db, body.guestNames);
    assertCouplesTogether(selectedGuests.guests.map((guest) => guest.id), await guestCoupleMap(this.db));
    try {
      const result = await this.db.dataSource.transaction(
        "SERIALIZABLE",
        async (manager) => {
          const tables = manager.getRepository(DiningTable);
          const reservations = manager.getRepository(Reservation);
          const table = await tables.findOne({
            where: { id: body.tableId!, active: true },
            lock: { mode: "pessimistic_write" },
          });
          if (!table || table.capacity < body.guests!)
            throw new ConflictException(
              "Цей стіл недоступний для вибраної кількості гостей.",
            );
          const activeReservations = await reservations
            .createQueryBuilder("r")
            .where("r.status IN (:...active)", { active: ACTIVE })
            .orderBy("r.id", "ASC")
            .setLock("pessimistic_write")
            .getMany();
          const selectedNames = new Set(selectedGuests.names.map(normalizeGuestIdentity));
          for (const previousReservation of activeReservations) {
            const keptIndexes = previousReservation.guestNames
              .map((name, index) => selectedNames.has(normalizeGuestIdentity(name)) ? -1 : index)
              .filter((index) => index >= 0);
            if (keptIndexes.length === previousReservation.guestNames.length) continue;
            previousReservation.guestNames = keptIndexes.map((index) => previousReservation.guestNames[index]);
            previousReservation.seatNumbers = previousReservation.seatNumbers.length === previousReservation.guests
              ? keptIndexes.map((index) => previousReservation.seatNumbers[index])
              : [];
            previousReservation.guests = keptIndexes.length;
            if (keptIndexes.length === 0) previousReservation.status = ReservationStatus.CANCELLED;
            await reservations.save(previousReservation);
          }
          const activeBookings = await reservations
            .createQueryBuilder("r")
            .where("r.tableId = :tableId", { tableId: table.id })
            .andWhere("r.status IN (:...active)", { active: ACTIVE })
            .getMany();
          const taken = takenSeatNumbers(activeBookings);
          if (body.seatNumbers!.some((seat) => taken.has(seat)))
            throw new ConflictException(
              "Одне з вибраних місць щойно зайняли. Оновіть схему.",
            );
          const entity = reservations.create({
            guestId,
            tableId: table.id,
            startsAt: null,
            endsAt: null,
            guests: body.guests!,
            guestNames: selectedGuests.names,
            seatNumbers: body.seatNumbers!,
            status: ReservationStatus.CONFIRMED,
            note: body.note?.trim() || null,
          });
          const saved = await reservations.save(entity);
          return {
            id: saved.id,
            guests: saved.guests,
            guestNames: saved.guestNames,
            seatNumbers: saved.seatNumbers,
            status: saved.status,
            table: {
              id: table.id,
              label: table.label,
              capacity: table.capacity,
            },
          };
        },
      );
      void this.push.notifyGuest(
        guestId,
        "Бронювання підтверджено",
        `Ваше місце за столом «${result.table.label}» заброньовано.`,
        "/?tab=reservation",
      );
      return result;
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      if (isReservationConflict(error))
        throw new ConflictException(
          "Цей стіл щойно забронювали. Оновіть доступність.",
        );
      throw error;
    }
  }
  @Get("mine") async mine(@Req() request: Request) {
    const guestId = await this.auth.guestIdFromRequest(request);
    return this.db
      .repo(Reservation)
      .find({
        where: { guestId },
        order: { tableId: "ASC", id: "ASC" },
        relations: { table: true },
      });
  }

  @Patch(":id") async updateMine(
    @Req() request: Request,
    @Param("id") id: string,
    @Body()
    body: {
      tableId?: string;
      guests?: number;
      guestNames?: string[];
      seatNumbers?: number[];
      note?: string;
    },
  ) {
    const guestId = await this.auth.guestIdFromRequest(request);
    if (
      !body?.tableId ||
      !Number.isInteger(body.guests) ||
      body.guests! < 1 ||
      body.guests! > 10 ||
      !validGuestNames(body.guestNames, body.guests!) ||
      !validSeatNumbers(body.seatNumbers, body.guests!) ||
      (body.note?.length ?? 0) > 500
    )
      throw new BadRequestException(
        "Вкажіть стіл, імена гостей та окреме місце для кожного.",
      );
    const selectedGuests = await resolveReservationGuests(this.db, body.guestNames);
    assertCouplesTogether(selectedGuests.guests.map((guest) => guest.id), await guestCoupleMap(this.db));
    try {
      return await this.db.dataSource.transaction(
        "SERIALIZABLE",
        async (manager) => {
          const reservations = manager.getRepository(Reservation);
          const reservation = await reservations.findOneBy({ id, guestId });
          if (!reservation)
            throw new NotFoundException("Бронювання не знайдено.");
          if (!ACTIVE.includes(reservation.status))
            throw new ConflictException("Це бронювання вже не можна змінити.");
          const table = await manager
            .getRepository(DiningTable)
            .findOne({
              where: { id: body.tableId!, active: true },
              lock: { mode: "pessimistic_write" },
            });
          if (!table || table.capacity < body.guests!)
            throw new ConflictException(
              "Цей стіл недоступний для вибраної кількості гостей.",
            );
          const activeBookings = await reservations
            .createQueryBuilder("r")
            .where("r.tableId = :tableId", { tableId: table.id })
            .andWhere("r.id != :reservationId", { reservationId: id })
            .andWhere("r.status IN (:...active)", { active: ACTIVE })
            .getMany();
          const taken = takenSeatNumbers(activeBookings);
          if (body.seatNumbers!.some((seat) => taken.has(seat)))
            throw new ConflictException(
              "Одне з вибраних місць щойно зайняли. Оновіть схему.",
            );
          reservation.tableId = table.id;
          reservation.startsAt = null;
          reservation.endsAt = null;
          reservation.guests = body.guests!;
          reservation.guestNames = selectedGuests.names;
          reservation.seatNumbers = body.seatNumbers!;
          reservation.status = ReservationStatus.CONFIRMED;
          reservation.note = body.note?.trim() || null;
          const saved = await reservations.save(reservation);
          return {
            id: saved.id,
            guests: saved.guests,
            guestNames: saved.guestNames,
            seatNumbers: saved.seatNumbers,
            note: saved.note,
            status: saved.status,
            table: {
              id: table.id,
              label: table.label,
              capacity: table.capacity,
            },
          };
        },
      );
    } catch (error) {
      if (
        error instanceof ConflictException ||
        error instanceof NotFoundException
      )
        throw error;
      if (isReservationConflict(error))
        throw new ConflictException(
          "Цей стіл щойно забронювали. Оновіть доступність.",
        );
      throw error;
    }
  }

  @Patch(":id/cancel") async cancelMine(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const guestId = await this.auth.guestIdFromRequest(request);
    const repo = this.db.repo(Reservation);
    const reservation = await repo.findOneBy({ id, guestId });
    if (!reservation) throw new NotFoundException("Бронювання не знайдено.");
    if (!ACTIVE.includes(reservation.status))
      throw new ConflictException("Це бронювання вже не можна скасувати.");
    reservation.status = ReservationStatus.CANCELLED;
    await repo.save(reservation);
    return { id: reservation.id, status: reservation.status };
  }
}

@Controller("organizer/reservations")
export class ReservationAdminController {
  constructor(
    private readonly auth: GuestAuthService,
    private readonly db: DatabaseService,
    private readonly push: PushService,
  ) {}
  @Get() async list(@Headers("x-organizer-key") key?: string) {
    if (!(await this.auth.authorizeOrganizer(key)))
      throw new UnauthorizedException();
    return this.db
      .repo(Reservation)
      .find({
        where: ACTIVE.map((status) => ({ status })),
        order: { tableId: "ASC", id: "ASC" },
        relations: { table: true, guest: true },
      });
  }
  @Post("tables") async createTable(
    @Body() body: { label?: string; capacity?: number },
    @Headers("x-organizer-key") key?: string,
  ) {
    if (!(await this.auth.authorizeOrganizer(key)))
      throw new UnauthorizedException();
    if (
      !body?.label?.trim() ||
      body.label.length > 50 ||
      !Number.isInteger(body.capacity) ||
      body.capacity! < 1 ||
      body.capacity! > 30
    )
      throw new BadRequestException(
        "Вкажіть назву столу й місткість від 1 до 30.",
      );
    return this.db
      .repo(DiningTable)
      .save(
        this.db
          .repo(DiningTable)
          .create({ label: body.label.trim(), capacity: body.capacity! }),
      );
  }
  @Patch(":id/status") async updateStatus(
    @Param("id") id: string,
    @Body() body: { status?: ReservationStatus },
    @Headers("x-organizer-key") key?: string,
  ) {
    if (!(await this.auth.authorizeOrganizer(key)))
      throw new UnauthorizedException();
    if (
      !body?.status ||
      !Object.values(ReservationStatus).includes(body.status)
    )
      throw new BadRequestException("Невідомий статус бронювання.");
    const repo = this.db.repo(Reservation);
    const reservation = await repo.findOne({
      where: { id },
      relations: { table: true },
    });
    if (!reservation) throw new BadRequestException("Бронювання не знайдено.");
    const previousStatus = reservation.status;
    reservation.status = body.status;
    try {
      await repo.save(reservation);
    } catch (error) {
      if (isReservationConflict(error))
        throw new ConflictException(
          "Цей стіл уже заброньований на вибраний час.",
        );
      throw error;
    }
    if (previousStatus !== reservation.status) {
      const confirmed = reservation.status === ReservationStatus.CONFIRMED;
      void this.push.notifyGuest(
        reservation.guestId,
        confirmed ? "Бронювання підтверджено" : "Бронювання скасовано",
        confirmed
          ? `Ваш стіл «${reservation.table.label}» підтверджено.`
          : `Бронювання столу «${reservation.table.label}» скасовано.`,
        "/?tab=reservation",
      );
    }
    return { id, status: reservation.status };
  }
}
