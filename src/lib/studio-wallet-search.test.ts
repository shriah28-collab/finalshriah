import { describe, it, expect } from "vitest";
import { matchesWalletEntry } from "./studio-wallet-search";
const cases = [
  {
    "entry": {
      "txn_date": "2026-12-07",
      "txn_type": "expense",
      "category": "Salary",
      "amount": 1234.5,
      "notes": "বেতন"
    },
    "query": "",
    "party": "Ahsan",
    "expected": true
  },
  {
    "entry": {
      "txn_date": "2026-12-07",
      "txn_type": "expense",
      "category": "Salary",
      "amount": 1234.5,
      "notes": "বেতন"
    },
    "query": "বেতন",
    "party": "Ahsan",
    "expected": true
  },
  {
    "entry": {
      "txn_date": "2026-12-07",
      "txn_type": "expense",
      "category": "Salary",
      "amount": 1234.5,
      "notes": "বেতন"
    },
    "query": "১২৩৪",
    "party": "Ahsan",
    "expected": true
  },
  {
    "entry": {
      "txn_date": "2026-12-07",
      "txn_type": "expense",
      "category": "Salary",
      "amount": 1234.5,
      "notes": "বেতন"
    },
    "query": "1234",
    "party": "Ahsan",
    "expected": true
  },
  {
    "entry": {
      "txn_date": "2026-12-07",
      "txn_type": "expense",
      "category": "Salary",
      "amount": 1234.5,
      "notes": "বেতন"
    },
    "query": "ahsan",
    "party": "Ahsan",
    "expected": true
  },
  {
    "entry": {
      "txn_date": "2026-12-07",
      "txn_type": "expense",
      "category": "Salary",
      "amount": 1234.5,
      "notes": "বেতন"
    },
    "query": "salary",
    "party": "Ahsan",
    "expected": true
  },
  {
    "entry": {
      "txn_date": "2026-12-07",
      "txn_type": "expense",
      "category": "Salary",
      "amount": 1234.5,
      "notes": "বেতন"
    },
    "query": "missing-987",
    "party": "Ahsan",
    "expected": false
  },
  {
    "query": "salary",
    "expected": true,
    "entry": {
      "txn_date": "2026-12-07",
      "txn_type": "expense",
      "category": "Salary",
      "amount": 1234.5,
      "notes": "বেতন"
    },
    "party": "Ahsan"
  },
  {
    "query": "EXPENSE",
    "expected": true,
    "entry": {
      "txn_date": "2026-12-07",
      "txn_type": "expense",
      "category": "Salary",
      "amount": 1234.5,
      "notes": "বেতন"
    },
    "party": "Ahsan"
  },
  {
    "query": "বেতন",
    "expected": true,
    "entry": {
      "txn_date": "2026-12-07",
      "txn_type": "expense",
      "category": "Salary",
      "amount": 1234.5,
      "notes": "বেতন"
    },
    "party": "Ahsan"
  },
  {
    "query": "ahsan",
    "expected": true,
    "entry": {
      "txn_date": "2026-12-07",
      "txn_type": "expense",
      "category": "Salary",
      "amount": 1234.5,
      "notes": "বেতন"
    },
    "party": "Ahsan"
  },
  {
    "query": "1234.5",
    "expected": true,
    "entry": {
      "txn_date": "2026-12-07",
      "txn_type": "expense",
      "category": "Salary",
      "amount": 1234.5,
      "notes": "বেতন"
    },
    "party": "Ahsan"
  },
  {
    "query": "১২৩৪.৫",
    "expected": true,
    "entry": {
      "txn_date": "2026-12-07",
      "txn_type": "expense",
      "category": "Salary",
      "amount": 1234.5,
      "notes": "বেতন"
    },
    "party": "Ahsan"
  },
  {
    "query": "2026-12-07",
    "expected": true,
    "entry": {
      "txn_date": "2026-12-07",
      "txn_type": "expense",
      "category": "Salary",
      "amount": 1234.5,
      "notes": "বেতন"
    },
    "party": "Ahsan"
  },
  {
    "query": "২০২৬-১২-০৭",
    "expected": true,
    "entry": {
      "txn_date": "2026-12-07",
      "txn_type": "expense",
      "category": "Salary",
      "amount": 1234.5,
      "notes": "বেতন"
    },
    "party": "Ahsan"
  },
  {
    "query": "",
    "expected": true,
    "entry": {
      "txn_date": "2026-12-07",
      "txn_type": "expense",
      "category": "Salary",
      "amount": 1234.5,
      "notes": "বেতন"
    },
    "party": "Ahsan"
  },
  {
    "query": "missing",
    "expected": false,
    "entry": {
      "txn_date": "2026-12-07",
      "txn_type": "expense",
      "category": "Salary",
      "amount": 1234.5,
      "notes": "বেতন"
    },
    "party": "Ahsan"
  }
];
describe("Wallet search",()=>{for(const c of cases)it("matches "+JSON.stringify(c.query)+" => "+c.expected,()=>expect(matchesWalletEntry(c.entry,c.query,c.party)).toBe(c.expected));});
