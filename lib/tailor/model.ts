export const measures = {
  bust: "Gjoksi",
  waist: "Beli",
  hips: "Ijet",
  length: "Gjatësia e fustanit",
  shoulder: "Gjerësia e shpatullave",
  back: "Shpatull deri në bel",
  sleeve: "Gjatësia e mëngës",
  arm: "Perimetri i krahut",
} as const;

export const statuses = {
  new: "E re",
  sewing: "Në punë",
  fitting: "Për provë",
  ready: "Gati",
  delivered: "E dorëzuar",
} as const;

export const methods = { cash: "Para në dorë", transfer: "Transfertë", other: "Tjetër" } as const;
export const currencies = ["EUR", "MKD"] as const;
export type Currency = (typeof currencies)[number];

export function money(cents: number, currency: Currency) {
  const amount = new Intl.NumberFormat("de-DE", {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(cents / 100);
  return `${amount}\u00a0${currency === "EUR" ? "€" : "MKD"}`;
}

export function decimal(value: number, places = 1) {
  return new Intl.NumberFormat("de-DE", { maximumFractionDigits: places }).format(value);
}

export function numberFromField(value: string) {
  return value.trim() === "" ? undefined : Number(value.trim().replace(",", "."));
}

export function localDay(d = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Skopje" }).format(d);
}

export function dateLabel(day: string) {
  const months = ["janar", "shkurt", "mars", "prill", "maj", "qershor", "korrik", "gusht", "shtator", "tetor", "nëntor", "dhjetor"];
  const [year, month, date] = day.split("-");
  return `${Number(date)} ${months[Number(month) - 1]} ${year}`;
}

export type Cut = {
  name: string;
  count: number;
  widthCm: number;
  lengthCm: number;
  note: string;
};

export type Placement = {
  piece: number;
  x: number;
  y: number;
  widthCm: number;
  lengthCm: number;
};

export function planFabric(cuts: Cut[], widthCm: number, reservePct: number) {
  // Bounding rectangles are kept on grain and laid on an open, single layer.
  const pieces = cuts.flatMap((cut, piece) =>
    Array.from({ length: cut.count }, () => ({ ...cut, piece })),
  ).sort((a, b) => b.lengthCm - a.lengthCm || b.widthCm - a.widthCm);
  if (pieces.length === 0 || pieces.some((piece) => piece.widthCm > widthCm)) return null;
  const rows: { y: number; used: number }[] = [];
  const layout: Placement[] = [];
  let lengthCm = 0;
  for (const piece of pieces) {
    let row = rows.find((candidate) => widthCm - candidate.used >= piece.widthCm);
    if (!row) {
      row = { y: lengthCm, used: 0 };
      rows.push(row);
      lengthCm += piece.lengthCm;
    }
    layout.push({
      piece: piece.piece, x: row.used, y: row.y,
      widthCm: piece.widthCm, lengthCm: piece.lengthCm,
    });
    row.used += piece.widthCm;
  }
  // Round the purchase length up to the next 5 cm after adding the reserve.
  const buyCm = Math.ceil((lengthCm * (100 + reservePct)) / 500) * 5;
  return { layout, lengthCm, buyCm };
}
