export type RentalUnit = 'hour' | 'day' | 'week';
export type RentalSelection = {startsAt: string; duration: number; unit: RentalUnit};
type Period = RentalSelection & {endsAt: string};

export function localDateTime(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function RentalPeriod({period}: {period: Period}) {
  const date = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short'});
  return <div className="rental-period">
    <span>{period.duration} {period.unit}{period.duration !== 1 && 's'}</span>
    <span>Starts {date.format(new Date(period.startsAt))}</span>
    <span>Ends {date.format(new Date(period.endsAt))}</span>
  </div>;
}
