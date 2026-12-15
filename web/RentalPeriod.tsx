import {numberLocale, rentalUnit, t} from './i18n';
export type RentalUnit = 'hour' | 'day' | 'week';
export type RentalSelection = {startsAt: string; duration: number; unit: RentalUnit};
type Period = RentalSelection & {endsAt: string};

export function localDateTime(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function RentalPeriod({period}: {period: Period}) {
  const date = new Intl.DateTimeFormat(numberLocale, {dateStyle: 'medium', timeStyle: 'short'});
  return <div className="rental-period">
    <span>{period.duration} {rentalUnit(period.unit, period.duration)}</span>
    <span>{t("Starts")} {date.format(new Date(period.startsAt))}</span>
    <span>{t("Ends")} {date.format(new Date(period.endsAt))}</span>
  </div>;
}
