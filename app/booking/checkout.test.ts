import { describe, expect, test } from "bun:test";
import { cardEnding, checkPayment, isBookingId, shapeExpiry, type Payment } from "./checkout";

/** The day the tests were written for. */
const TODAY = "2026-12-13";

const good: Payment = {
  name: "Alex Morgan",
  email: "alex.morgan@example.com",
  card: "4242 4242 4242 4242",
  expiry: "08/28",
  securityCode: "123",
};

describe("checkPayment", () => {
  test("finds nothing wrong with a payment filled in properly", () => {
    expect(checkPayment(good, TODAY)).toEqual({});
  });

  test("allows for how people type: spaces around, hyphens in the card, a one-digit month", () => {
    expect(
      checkPayment({
        name: "  Alex Morgan ",
        email: " alex.morgan@example.com ",
        card: "4242-4242-4242-4242",
        expiry: " 8 / 28 ",
        securityCode: " 1234 ",
      }, TODAY),
    ).toEqual({});
  });

  test("names every field left empty", () => {
    const errors = checkPayment({ name: " ", email: "", card: "", expiry: "", securityCode: "" }, TODAY);
    expect(Object.keys(errors).sort()).toEqual(["card", "email", "expiry", "name", "securityCode"]);
    expect(errors.name).toBe("Enter the name the booking is under.");
    expect(errors.email).toBe("Enter an email address. We send the tickets to it.");
  });

  test("says what this email address lacks", () => {
    const mistake = (email: string) => checkPayment({ ...good, email }, TODAY).email;
    expect(mistake("alex morgan@example.com")).toBe("An email address has no spaces in it.");
    expect(mistake("alex.morgan")).toBe("This has no @. An email address looks like name@example.com.");
    expect(mistake("alex@morgan@example.com")).toBe("This has two @s. An email address has one.");
    expect(mistake("@example.com")).toBe("Add the part before the @, like name@example.com.");
    expect(mistake("alex.morgan@")).toBe("Add the part after the @, like example.com.");
    expect(mistake("alex.morgan@example")).toBe("The part after the @ needs a dot, like example.com.");
    expect(mistake("alex.morgan@example.")).toBe("The part after the @ needs a dot, like example.com.");
  });

  test("wants a card number of 13 to 19 digits, and says how many this one has", () => {
    const mistake = (card: string) => checkPayment({ ...good, card }, TODAY).card;
    expect(mistake("4242 4242 424")).toBe("A card number has 13 to 19 digits. This one has 11.");
    expect(mistake("4242 4242 4242 4242 4242")).toBe("A card number has 13 to 19 digits. This one has 20.");
    expect(mistake("4242 4242 4242 424x")).toBe("A card number is digits only.");
    expect(mistake("4242424242424")).toBeUndefined();
    expect(mistake("4242424242424242424")).toBeUndefined();
  });

  test("wants an expiration date written as a month and a year, not yet past", () => {
    const mistake = (expiry: string) => checkPayment({ ...good, expiry }, TODAY).expiry;
    expect(mistake("13/28")).toBe("Write the expiration date as month and year, like 08/28.");
    expect(mistake("00/28")).toBe("Write the expiration date as month and year, like 08/28.");
    expect(mistake("August 2028")).toBe("Write the expiration date as month and year, like 08/28.");
    expect(mistake("11/26")).toBe("This card has expired. Use another one.");
    // The card is good to the end of the month on it, and today is 13 December 2026.
    expect(mistake("12/26")).toBeUndefined();
  });

  test("wants a security code of 3 or 4 digits", () => {
    const mistake = (securityCode: string) => checkPayment({ ...good, securityCode }, TODAY).securityCode;
    expect(mistake("12")).toBe("A security code has 3 or 4 digits. This one has 2.");
    expect(mistake("12345")).toBe("A security code has 3 or 4 digits. This one has 5.");
    expect(mistake("1234")).toBeUndefined();
  });
});

test("cardEnding is the last four digits of the card, however it was typed", () => {
  expect(cardEnding("4242 4242 4242 4242")).toBe("4242");
  expect(cardEnding("4000-0000-0000-0005")).toBe("0005");
  expect(cardEnding(" 4242424242421234 ")).toBe("1234");
});

test("isBookingId tells a booking's id from anything else an address could hold", () => {
  expect(isBookingId("3f2b8c1e-9a4d-4e7f-8b6a-1c2d3e4f5a6b")).toBe(true);
  expect(isBookingId("3F2B8C1E-9A4D-4E7F-8B6A-1C2D3E4F5A6B")).toBe(true);
  expect(isBookingId("")).toBe(false);
  expect(isBookingId("MQ7F-3K92")).toBe(false);
  expect(isBookingId("3f2b8c1e9a4d4e7f8b6a1c2d3e4f5a6b")).toBe(false);
  expect(isBookingId("3f2b8c1e-9a4d-4e7f-8b6a-1c2d3e4f5a6b' OR 1=1")).toBe(false);
});

describe("shapeExpiry", () => {
  type Field = { value: string; caret: number };

  /** Types each key at the caret, as a browser would, and the field shapes what it then holds. */
  function type(keys: string, field: Field = { value: "", caret: 0 }): Field {
    for (const key of keys) {
      const value = field.value.slice(0, field.caret) + key + field.value.slice(field.caret);
      field = shapeExpiry(value, field.caret + 1, "insertText");
    }
    return field;
  }

  /** Pastes over whatever the field held. */
  const paste = (text: string): Field => shapeExpiry(text, text.length, "insertFromPaste");

  /** Whether Pay takes the date as written. */
  const accepted = (expiry: string) => checkPayment({ ...good, expiry }, TODAY).expiry === undefined;

  test("puts the slash after the month as the second digit is typed", () => {
    expect(type("0")).toEqual({ value: "0", caret: 1 });
    expect(type("08")).toEqual({ value: "08/", caret: 3 });
    expect(type("0828")).toEqual({ value: "08/28", caret: 5 });
  });

  test("takes a slash typed after the month as the one already there, never a second", () => {
    expect(type("08/")).toEqual({ value: "08/", caret: 3 });
    expect(type("08/28")).toEqual({ value: "08/28", caret: 5 });
    expect(type("08//28")).toEqual({ value: "08/28", caret: 5 });
  });

  test("leaves a month of one digit for its slash, as the customer writes it", () => {
    expect(type("8")).toEqual({ value: "8", caret: 1 });
    expect(type("8/")).toEqual({ value: "8/", caret: 2 });
    expect(type("8/28")).toEqual({ value: "8/28", caret: 4 });
  });

  test("shapes a pasted date, with or without its slash", () => {
    expect(paste("0828")).toEqual({ value: "08/28", caret: 5 });
    expect(paste("08/28")).toEqual({ value: "08/28", caret: 5 });
    expect(paste(" 08 / 28 ")).toEqual({ value: "08/28", caret: 5 });
  });

  test("ends every natural way of writing the date in one Pay takes", () => {
    for (const field of [type("0828"), type("08/28"), type("8/28"), paste("0828"), paste("08/28")]) {
      expect(field.value).not.toContain("//");
      expect(accepted(field.value)).toBe(true);
    }
  });

  test("keeps one slash when one is typed beside it in the middle, the caret after it", () => {
    expect(type("/", { value: "08/28", caret: 3 })).toEqual({ value: "08/28", caret: 3 });
    expect(type("/", { value: "08/28", caret: 2 })).toEqual({ value: "08/28", caret: 3 });
  });

  test("lets a deletion stand as it is, so the slash can be taken out", () => {
    expect(shapeExpiry("08", 2, "deleteContentBackward")).toEqual({ value: "08", caret: 2 });
  });

  test("leaves anything that isn't digits and slashes alone, for Pay to say what is wrong", () => {
    expect(shapeExpiry("Aug 28", 6, "insertText")).toEqual({ value: "Aug 28", caret: 6 });
  });
});
