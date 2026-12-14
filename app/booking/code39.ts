// Code 39: the bar code a booking code is printed as, so the door can scan it.
//
// It covers capitals, digits, the hyphen and a few signs, which is all a booking code is made of.
// Each character is nine elements, bar and space by turns starting with a bar, three of them wide
// and six narrow; a narrow space stands between characters, and an asterisk starts and ends the
// code. A plain module: it imports nothing from React Router, or from React.

/**
 * Each character's nine elements, bar first, "1" for wide: the standard table (ISO/IEC 16388).
 * The 40 characters before "$" have two wide bars and one wide space; "$", "/", "+" and "%"
 * have three wide spaces.
 */
const PATTERNS: Record<string, string> = {
  "0": "000110100",
  "1": "100100001",
  "2": "001100001",
  "3": "101100000",
  "4": "000110001",
  "5": "100110000",
  "6": "001110000",
  "7": "000100101",
  "8": "100100100",
  "9": "001100100",
  A: "100001001",
  B: "001001001",
  C: "101001000",
  D: "000011001",
  E: "100011000",
  F: "001011000",
  G: "000001101",
  H: "100001100",
  I: "001001100",
  J: "000011100",
  K: "100000011",
  L: "001000011",
  M: "101000010",
  N: "000010011",
  O: "100010010",
  P: "001010010",
  Q: "000000111",
  R: "100000110",
  S: "001000110",
  T: "000010110",
  U: "110000001",
  V: "011000001",
  W: "111000000",
  X: "010010001",
  Y: "110010000",
  Z: "011010000",
  "-": "010000101",
  ".": "110000100",
  " ": "011000100",
  "*": "010010100",
  $: "010101000",
  "/": "010100010",
  "+": "010001010",
  "%": "000101010",
};

/** The characters a Code 39 bar code can carry, start and stop sign aside. */
export function canEncode(text: string): boolean {
  return [...text].every((character) => character !== "*" && character in PATTERNS);
}

/**
 * The elements of `text` as a bar code, start and stop included: `true` for wide, bar and space
 * by turns starting with a bar, with the narrow space between characters in place.
 */
export function code39Elements(text: string): boolean[] {
  if (!canEncode(text)) throw new Error(`Code 39 can't carry "${text}"`);
  const characters = [..."*" + text + "*"];
  return characters.flatMap((character, index) => {
    const elements = [...PATTERNS[character]].map((element) => element === "1");
    return index < characters.length - 1 ? [...elements, false] : elements;
  });
}

export type BarCode = {
  /** Each bar's left edge and width, in pixels from the left edge of the quiet zone. */
  bars: { x: number; width: number }[];
  /** Quiet zone, bars and quiet zone. */
  width: number;
};

/**
 * The bars of `text`, laid out in whole pixels: `narrow` pixels for a narrow element, `wide` for
 * a wide one (2.5 times as wide by default, inside the standard's 2 to 3), and a quiet zone of
 * ten narrow elements each side, the least a scanner needs to find the code's ends.
 */
export function code39(
  text: string,
  { narrow = 2, wide = 5, quiet = 10 * narrow }: { narrow?: number; wide?: number; quiet?: number } = {},
): BarCode {
  const bars: BarCode["bars"] = [];
  let x = quiet;
  for (const [index, isWide] of code39Elements(text).entries()) {
    const width = isWide ? wide : narrow;
    if (index % 2 === 0) bars.push({ x, width });
    x += width;
  }
  return { bars, width: x + quiet };
}
