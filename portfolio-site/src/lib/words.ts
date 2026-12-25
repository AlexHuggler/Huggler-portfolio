const SMALL = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** Small counts as words for running text ("six years"); anything larger as digits. */
export const inWords = (n: number): string => SMALL[n] ?? n.toLocaleString("en-US");

export const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
