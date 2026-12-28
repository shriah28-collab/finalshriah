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
    "expected": false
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
    "expected": false
  },
  {
    "entry": {
      "txn_date": "2026-12-07",
      "txn_type": "expense",
      "category": "Salary",
      "amount": 1234.5,
      "notes": "বেতন"
    },
    "query": "2026-12-07",
    "party": "Ahsan",
    "expected": false
  },
  {
    "entry": {
      "txn_date": "2026-12-07",
      "txn_type": "expense",
      "category": "Salary",
      "amount": 1234.5,
      "notes": "বেতন"
    },
    "query": "expense",
    "party": "Ahsan",
    "expected": false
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
    "entry": {
      "txn_date": "2026-12-07",
      "txn_type": "expense",
      "category": "Salary",
      "amount": 1234.5,
      "notes": "বেতন"
    },
    "query": "  SALARY  ",
    "party": "Ahsan",
    "expected": true
  },
  {
    "entry": {
      "txn_date": "2026-12-07",
      "txn_type": "expense",
      "category": "Salary",
      "amount": 1234.5,
      "notes": null
    },
    "query": "salary",
    "party": "Ahsan",
    "expected": true
  },
  {
    "entry": {
      "txn_date": "2026-12-07",
      "txn_type": "expense",
      "category": null,
      "amount": 1234.5,
      "notes": "বেতন"
    },
    "query": "salary",
    "party": "Ahsan",
    "expected": false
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
    "party": null,
    "expected": false
  },
  {
    "entry": {
      "txn_date": "2026-12-07",
      "txn_type": "expense",
      "category": null,
      "amount": 1234.5,
      "notes": null
    },
    "query": "expense",
    "party": null,
    "expected": false
  },
  {
    "entry": {
      "txn_date": "2026-12-07",
      "txn_type": "expense",
      "category": null,
      "amount": 1234.5,
      "notes": null
    },
    "query": "missing",
    "party": null,
    "expected": false
  },
  {
    "entry": {
      "txn_date": "2026-12-07",
      "txn_type": "expense",
      "category": null,
      "amount": 1234.5,
      "notes": null
    },
    "query": "   ",
    "party": null,
    "expected": true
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
    "query": "SALARY",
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
    "query": "  ahsan  ",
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
    "query": "   ",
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
    "query": "expense",
    "expected": false,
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
    "expected": false,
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
    "expected": false,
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
