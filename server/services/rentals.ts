import {z} from 'zod';
import {query, type Db} from '../db.js';
import {assert} from '../util.js';

const unitHours = {hour: 1, day: 24, week: 168};
const unit = z.enum(['hour', 'day', 'week']);
const duration = z.number().int().min(1).max(8760);

export const rentalRules = z.object({
  unit, minDuration: duration, maxDuration: duration
}).refine(rules => rules.minDuration <= rules.maxDuration && rules.maxDuration * unitHours[rules.unit] <= 8760,
  'Set a minimum no greater than the maximum. Rentals can last up to 365 days.');

export const rentalSelection = z.object({startsAt: z.iso.datetime(), unit, duration});
type Selection = z.infer<typeof rentalSelection>;
export type RentalPeriod = Selection & {endsAt: string};

export function rentalWindow(rules: z.infer<typeof rentalRules> | undefined, selection: Selection | null | undefined): RentalPeriod {
  assert(rules, 'This listing has no rental schedule.', 409);
  assert(selection, 'Choose a start time and duration for the rental.');
  assert(selection.unit === rules.unit, 'The rental rate changed. Select your rental dates again.', 409);
  assert(selection.duration >= rules.minDuration && selection.duration <= rules.maxDuration,
    `Choose between ${rules.minDuration} and ${rules.maxDuration} ${rules.unit}s.`);
  const start = Date.parse(selection.startsAt);
  assert(Number.isFinite(start) && start > Date.now(), 'The rental must start in the future.');
  const end = start + selection.duration * unitHours[selection.unit] * 3_600_000;
  assert(end < Date.UTC(9999, 0, 1), 'Choose an earlier rental date.');
  return {...selection, startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString()};
}

// Peak occupancy lets different non-overlapping reservations share the same units.
export async function reservedRentalUnits(variantId: string, start: Date, end: Date | null, target?: Db, except: string | null = null) {
  const bookings = await query<{startsAt: Date; endsAt: Date; quantity: number}>(`
    SELECT rb.startsAt,rb.endsAt,oi.quantity-oi.refundedQuantity AS quantity FROM RentalBookings rb
    JOIN OrderItems oi ON oi.id=rb.orderItemId
    WHERE rb.variantId=@variant AND rb.endsAt>@start AND (@end IS NULL OR rb.startsAt<@end)
      AND (@except IS NULL OR rb.orderItemId<>TRY_CONVERT(uniqueidentifier,@except))
      AND (rb.state='confirmed' OR (rb.state='held' AND rb.holdUntil>SYSUTCDATETIME()))
      AND oi.quantity>oi.refundedQuantity
  `, {variant: variantId, start, end, except}, target);
  const boundaries: [number, number][] = [];
  for (const booking of bookings) {
    boundaries.push([Math.max(+start, +booking.startsAt), booking.quantity],
      [Math.min(end ? +end : Infinity, +booking.endsAt), -booking.quantity]);
  }
  boundaries.sort(([timeA, deltaA], [timeB, deltaB]) => timeA - timeB || deltaA - deltaB);
  let busy = 0;
  let peak = 0;
  for (const [, change] of boundaries) {
    busy += change;
    peak = Math.max(peak, busy);
  }
  return peak;
}

export async function rentalCapacity(variantId: string, start: Date, end: Date, target: Db, except: string | null = null) {
  const [variant] = await query<{stock: number}>('SELECT stock FROM ProductVariants WITH(UPDLOCK) WHERE id=@id', {id: variantId}, target);
  assert(variant, 'This rental is unavailable.', 409);
  return variant.stock - await reservedRentalUnits(variantId, start, end, target, except);
}

export async function confirmRentals(vendorOrderId: string, target: Db) {
  const bookings = await query(`
    SELECT rb.*,oi.quantity FROM RentalBookings rb JOIN OrderItems oi ON oi.id=rb.orderItemId
    WHERE oi.vendorOrderId=@id ORDER BY rb.variantId
  `, {id: vendorOrderId}, target);
  let confirmed = true;
  for (const booking of bookings) {
    const now = Date.now();
    const held = booking.state === 'held' && +new Date(booking.holdUntil) > now;
    const available = +new Date(booking.endsAt) > now && (held || +new Date(booking.startsAt) > now) &&
      await rentalCapacity(booking.variantId, booking.startsAt, booking.endsAt, target, booking.orderItemId) >= booking.quantity;
    await query('UPDATE RentalBookings SET state=@state WHERE orderItemId=@id',
      {id: booking.orderItemId, state: available ? 'confirmed' : 'unavailable'}, target);
    if (!available) confirmed = false;
  }
  return confirmed;
}
