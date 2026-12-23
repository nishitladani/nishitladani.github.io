// Prices an item can be bought at: "50eb or 500eb" has two, "1,000eb, then 5,000eb to upgrade" starts at one.
export const prices = (i) => (i.eb === null ? [] : [i.eb, ...[...(i.cost ?? '').split(', then')[0].matchAll(/([\d,]+)eb/g)].map((m) => +m[1].replace(/,/g, ''))]);
// Within budget, or at exactly this price.
export const inPrice = (i, amount, exact) => !amount || (exact ? prices(i).includes(amount) : i.eb !== null && i.eb <= amount);
