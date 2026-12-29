import { expect, it } from "vitest";
import { networkKey } from "./client-network";

it("keeps IPv4 and groups IPv6 by /64", () => {
  expect(networkKey("95.1.2.3")).toBe("95.1.2.3");
  expect(networkKey("2001:0db8:1:2:aaaa::1")).toBe("2001:db8:1:2::/64");
  expect(networkKey("2001:db8:1:2:ffff:eeee:dddd:cccc")).toBe("2001:db8:1:2::/64");
  expect(networkKey("2001:db8::5")).toBe("2001:db8:0:0::/64");
  expect(networkKey(null)).toBe("unknown");
});
