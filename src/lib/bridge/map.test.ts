import { describe, expect, it } from "vitest";
import { bridgeToRows, eurosToCents } from "./map";

describe("bridgeToRows", () => {
  it("keeps booked operations and drops future or deleted ones", () => {
    const rows = bridgeToRows(
      [
        {
          id: 1,
          clean_description: "CB Mad Cours",
          provider_description: "PAIEMENT PAR CARTE MARJANE",
          amount: -6.92,
          transaction_date: "2024-11-09",
          booking_date: "2024-11-09",
          currency_code: "EUR",
          operation_type: "card",
          account_id: 42,
        },
        { id: 2, amount: -10, date: "2024-11-10", future: true, account_id: 42 },
        { id: 3, amount: -10, date: "2024-11-10", deleted: true, account_id: 42 },
      ],
      [{ id: 42, name: "Compte courant", iban: "FR76TEST" }]
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      transactionDate: "2024-11-09",
      bookingDate: "2024-11-09",
      accountNumber: "FR76TEST",
      accountLabel: "Compte courant",
      operationLabel: "CB Mad Cours",
      fullLabel: "PAIEMENT PAR CARTE MARJANE",
      amountCents: -692,
      currency: "EUR",
      pointed: true,
    });
  });

  it("rounds the euro amount to cents", () => {
    expect(eurosToCents(-6.92)).toBe(-692);
    expect(eurosToCents(2758.54)).toBe(275854);
  });
});
