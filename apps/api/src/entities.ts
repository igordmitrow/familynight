import { randomBytes } from 'node:crypto';
import { BeforeInsert, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany, OneToOne, PrimaryColumn, UpdateDateColumn } from 'typeorm';

const newId = () => `c${randomBytes(16).toString('base64url')}`;

export enum StaffRole { ORGANIZER = 'ORGANIZER', SERVER = 'SERVER', KITCHEN = 'KITCHEN' }
export enum TargetKind { PERSON = 'PERSON', COUPLE = 'COUPLE', SIBLINGS = 'SIBLINGS' }
export enum PhotoStatus { PENDING = 'PENDING', APPROVED = 'APPROVED', REJECTED = 'REJECTED' }
export enum OrderStatus { NEW = 'NEW', ACCEPTED = 'ACCEPTED', PREPARING = 'PREPARING', READY = 'READY', SERVED = 'SERVED', CANCELLED = 'CANCELLED' }
export enum OrderSource { QR = 'QR', WAITER = 'WAITER', WEBSITE = 'WEBSITE' }
export enum ReservationStatus { PENDING = 'PENDING', CONFIRMED = 'CONFIRMED', CANCELLED = 'CANCELLED' }

abstract class CuidEntity {
  @PrimaryColumn('text') id!: string;
  @BeforeInsert() assignId() { this.id ??= newId(); }
}

@Entity({ name: 'Guest' })
export class Guest extends CuidEntity {
  @Column('text', { unique: true }) login!: string;
  @Column('text') displayName!: string;
  @Column('text', { nullable: true }) familyName!: string | null;
  @Column('text', { unique: true, nullable: true }) accessCodeHash!: string | null;
  @Column('integer', { default: 1 }) codeVersion!: number;
  @Column('boolean', { default: true }) codeActive!: boolean;
  @CreateDateColumn({ type: 'timestamp' }) createdAt!: Date;
  @OneToOne(() => RiddleAssignment, (a) => a.guest) assignment?: RiddleAssignment | null;
  @OneToMany(() => GuestCoupleMember, (member) => member.guest) coupleMemberships?: GuestCoupleMember[];
  @OneToMany(() => PhotoSubmission, (p) => p.guest) submissions?: PhotoSubmission[];
  @OneToMany(() => PhotoLike, (like) => like.guest) photoLikes?: PhotoLike[];
  @OneToMany(() => Reservation, (r) => r.guest) reservations?: Reservation[];
  @OneToMany(() => Order, (o) => o.guest) orders?: Order[];
  @OneToMany(() => GuestSession, (s) => s.guest) sessions?: GuestSession[];
}

@Entity({ name: 'GuestCouple' })
export class GuestCouple extends CuidEntity {
  @CreateDateColumn({ type: 'timestamp' }) createdAt!: Date;
  @OneToMany(() => GuestCoupleMember, (member) => member.couple, { cascade: true }) members?: GuestCoupleMember[];
  @OneToMany(() => RiddleAssignment, (assignment) => assignment.targetCouple) assignments?: RiddleAssignment[];
  @OneToMany(() => RiddleAssignment, (assignment) => assignment.ownerCouple) ownerAssignments?: RiddleAssignment[];
}

@Entity({ name: 'GuestCoupleMember' })
@Index(['guestId'], { unique: true })
@Index(['coupleId'])
export class GuestCoupleMember extends CuidEntity {
  @Column('text') coupleId!: string;
  @Column('text') guestId!: string;
  @ManyToOne(() => GuestCouple, (couple) => couple.members, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'coupleId' }) couple!: GuestCouple;
  @ManyToOne(() => Guest, (guest) => guest.coupleMemberships, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'guestId' }) guest!: Guest;
}

@Entity({ name: 'GuestSession' })
@Index(['guestId', 'expiresAt'])
export class GuestSession extends CuidEntity {
  @Column('text', { unique: true }) tokenHash!: string;
  @Column('text') guestId!: string;
  @Column('timestamp') expiresAt!: Date;
  @Column('timestamp', { nullable: true }) revokedAt!: Date | null;
  @CreateDateColumn({ type: 'timestamp' }) createdAt!: Date;
  @ManyToOne(() => Guest, (g) => g.sessions, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'guestId' }) guest!: Guest;
}

@Entity({ name: 'PushSubscription' })
@Index(['guestId'])
export class PushSubscription extends CuidEntity {
  @Column('text') guestId!: string;
  @Column('text', { unique: true }) endpoint!: string;
  @Column('text') p256dh!: string;
  @Column('text') auth!: string;
  @CreateDateColumn({ type: 'timestamp' }) createdAt!: Date;
  @ManyToOne(() => Guest, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'guestId' }) guest!: Guest;
}

@Entity({ name: 'StaffUser' })
export class StaffUser extends CuidEntity {
  @Column('text') displayName!: string;
  @Column('text', { unique: true }) email!: string;
  @Column('text') passwordHash!: string;
  @Column({ type: 'enum', enum: StaffRole, enumName: 'StaffRole' }) role!: StaffRole;
  @Column('boolean', { default: true }) active!: boolean;
  @CreateDateColumn({ type: 'timestamp' }) createdAt!: Date;
}

@Entity({ name: 'RiddleAssignment' })
@Index(['ownerCoupleId'], { unique: true, where: '"ownerCoupleId" IS NOT NULL' })
export class RiddleAssignment extends CuidEntity {
  @Column('text') guestId!: string;
  @Column({ type: 'enum', enum: TargetKind, enumName: 'TargetKind' }) targetKind!: TargetKind;
  @Column('text') riddleText!: string;
  @Column('text', { array: true }) targetGuestIds!: string[];
  @Column('text', { nullable: true }) targetCoupleId!: string | null;
  @Column('text', { nullable: true }) ownerCoupleId!: string | null;
  @Column('boolean', { default: true }) active!: boolean;
  @OneToOne(() => Guest, (g) => g.assignment, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'guestId' }) guest!: Guest;
  @ManyToOne(() => GuestCouple, (couple) => couple.assignments, { nullable: true, onDelete: 'RESTRICT' }) @JoinColumn({ name: 'targetCoupleId' }) targetCouple?: GuestCouple | null;
  @ManyToOne(() => GuestCouple, (couple) => couple.ownerAssignments, { nullable: true, onDelete: 'RESTRICT' }) @JoinColumn({ name: 'ownerCoupleId' }) ownerCouple?: GuestCouple | null;
  @OneToMany(() => PhotoSubmission, (p) => p.assignment) submissions?: PhotoSubmission[];
  @CreateDateColumn({ type: 'timestamp' }) createdAt!: Date;
  @UpdateDateColumn({ type: 'timestamp' }) updatedAt!: Date;
}

@Entity({ name: 'PhotoSubmission' })
@Index(['status', 'submittedAt'])
export class PhotoSubmission extends CuidEntity {
  @Column('text') guestId!: string;
  @Column('text', { nullable: true }) assignmentId!: string | null;
  @Column('text') objectKey!: string;
  @Column('text', { nullable: true }) previewObjectKey!: string | null;
  @Column('text', { nullable: true }) caption!: string | null;
  @Column({ type: 'enum', enum: PhotoStatus, enumName: 'PhotoStatus', default: PhotoStatus.PENDING }) status!: PhotoStatus;
  @CreateDateColumn({ type: 'timestamp' }) submittedAt!: Date;
  @Column('timestamp', { nullable: true }) reviewedAt!: Date | null;
  @ManyToOne(() => Guest, (g) => g.submissions) @JoinColumn({ name: 'guestId' }) guest!: Guest;
  @ManyToOne(() => RiddleAssignment, (a) => a.submissions, { nullable: true }) @JoinColumn({ name: 'assignmentId' }) assignment!: RiddleAssignment | null;
  @OneToMany(() => PhotoLike, (like) => like.photo) likes?: PhotoLike[];
}

@Entity({ name: 'PhotoLike' })
@Index(['photoId', 'guestId'], { unique: true })
@Index(['guestId'])
export class PhotoLike extends CuidEntity {
  @Column('text') photoId!: string;
  @Column('text') guestId!: string;
  @CreateDateColumn({ type: 'timestamp' }) createdAt!: Date;
  @ManyToOne(() => PhotoSubmission, (photo) => photo.likes, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'photoId' }) photo!: PhotoSubmission;
  @ManyToOne(() => Guest, (guest) => guest.photoLikes, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'guestId' }) guest!: Guest;
}

@Entity({ name: 'CafeTable' })
export class CafeTable extends CuidEntity {
  @Column('text') label!: string;
  @Column('text') zone!: string;
  @Column('text', { unique: true }) qrToken!: string;
  @Column('boolean', { default: true }) active!: boolean;
  @OneToMany(() => Order, (o) => o.table) orders?: Order[];
}

@Entity({ name: 'MenuItem' })
export class MenuItem extends CuidEntity {
  @Column('text') name!: string;
  @Column('text', { nullable: true }) description!: string | null;
  @Column('text') category!: string;
  @Column('integer') priceCents!: number;
  @Column('text', { array: true, nullable: true }) allergens!: string[] | null;
  @Column('text', { default: 'DINING_HALL' }) location!: string;
  @Column('text', { nullable: true }) limitGroup!: string | null;
  @Column('integer', { default: 1 }) limitUnits!: number;
  @Column('integer', { nullable: true }) perPersonLimit!: number | null;
  @Column('boolean', { default: true }) available!: boolean;
  @Column('integer', { default: 0 }) sortOrder!: number;
  @OneToMany(() => OrderItem, (i) => i.menuItem) orderItems?: OrderItem[];
}

@Entity({ name: 'Order' })
@Index(['status', 'createdAt'])
export class Order extends CuidEntity {
  @Column('text', { nullable: true }) guestId!: string | null;
  @Column('text', { nullable: true }) tableId!: string | null;
  @Column('text', { nullable: true }) tableLabel!: string | null;
  @Column('text') guestName!: string;
  @Column({ type: 'enum', enum: OrderSource, enumName: 'OrderSource' }) source!: OrderSource;
  @Column({ type: 'enum', enum: OrderStatus, enumName: 'OrderStatus', default: OrderStatus.NEW }) status!: OrderStatus;
  @Column('text', { nullable: true }) note!: string | null;
  @CreateDateColumn({ type: 'timestamp' }) createdAt!: Date;
  @UpdateDateColumn({ type: 'timestamp' }) updatedAt!: Date;
  @ManyToOne(() => Guest, (g) => g.orders, { nullable: true, onDelete: 'SET NULL' }) @JoinColumn({ name: 'guestId' }) guest?: Guest | null;
  @ManyToOne(() => CafeTable, (t) => t.orders, { nullable: true, onDelete: 'SET NULL' }) @JoinColumn({ name: 'tableId' }) table?: CafeTable | null;
  @OneToMany(() => OrderItem, (i) => i.order, { cascade: true }) items?: OrderItem[];
}

@Entity({ name: 'OrderItem' })
export class OrderItem extends CuidEntity {
  @Column('text') orderId!: string;
  @Column('text', { nullable: true }) menuItemId!: string | null;
  @Column('text') itemName!: string;
  @Column('integer') unitPriceCents!: number;
  @Column('integer') quantity!: number;
  @ManyToOne(() => Order, (o) => o.items, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'orderId' }) order!: Order;
  @ManyToOne(() => MenuItem, (m) => m.orderItems, { nullable: true, onDelete: 'SET NULL' }) @JoinColumn({ name: 'menuItemId' }) menuItem?: MenuItem | null;
}

@Entity({ name: 'DiningTable' })
export class DiningTable extends CuidEntity {
  @Column('text') label!: string;
  @Column('integer') capacity!: number;
  @Column('boolean', { default: true }) active!: boolean;
  @OneToMany(() => Reservation, (r) => r.table) reservations?: Reservation[];
}

@Entity({ name: 'Reservation' })
@Index(['tableId', 'startsAt', 'endsAt'])
export class Reservation extends CuidEntity {
  @Column('text') guestId!: string;
  @Column('text') tableId!: string;
  @Column('timestamp', { nullable: true }) startsAt!: Date | null;
  @Column('timestamp', { nullable: true }) endsAt!: Date | null;
  @Column('integer') guests!: number;
  @Column('text', { array: true, default: '{}' }) guestNames!: string[];
  @Column('integer', { array: true, default: '{}' }) seatNumbers!: number[];
  @Column({ type: 'enum', enum: ReservationStatus, enumName: 'ReservationStatus', default: ReservationStatus.PENDING }) status!: ReservationStatus;
  @Column('text', { nullable: true }) note!: string | null;
  @ManyToOne(() => Guest, (g) => g.reservations) @JoinColumn({ name: 'guestId' }) guest!: Guest;
  @ManyToOne(() => DiningTable, (t) => t.reservations) @JoinColumn({ name: 'tableId' }) table!: DiningTable;
}

@Entity({ name: 'ScheduleItem' })
export class ScheduleItem extends CuidEntity {
  @Column('text') title!: string;
  @Column('text', { nullable: true }) description!: string | null;
  @Column('timestamp') startsAt!: Date;
  @Column('timestamp', { nullable: true }) endsAt!: Date | null;
  @Column('text', { nullable: true }) location!: string | null;
  @Column('integer', { default: 0 }) sortOrder!: number;
}

@Entity({ name: 'CafeHours' })
export class CafeHours {
  @PrimaryColumn('text', { default: 'main' }) id = 'main';
  @Column('text') openAt!: string;
  @Column('text') closeAt!: string;
  @Column('text', { default: 'Години роботи кав’ярні' }) label!: string;
}

@Entity({ name: 'VenueMap' })
export class VenueMap {
  @PrimaryColumn('text', { default: 'main' }) id = 'main';
  @Column('text', { default: 'Схема гостьового центру' }) title!: string;
  @Column('text', { nullable: true }) imageUrl!: string | null;
  @Column('text', { nullable: true }) description!: string | null;
}

export const ENTITIES = [Guest, GuestSession, PushSubscription, StaffUser, GuestCouple, GuestCoupleMember, RiddleAssignment, PhotoSubmission, PhotoLike, CafeTable, MenuItem, Order, OrderItem, DiningTable, Reservation, ScheduleItem, CafeHours, VenueMap];
