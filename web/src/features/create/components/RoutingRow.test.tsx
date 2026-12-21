// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { RoutingRow } from "./RoutingRow";

afterEach(cleanup);

describe("RoutingRow", () => {
  it("shows the prompt and announces that a workflow is being chosen", () => {
    render(
      <ul>
        <RoutingRow prompt="a fox in the snow" ratio={1} />
      </ul>,
    );
    expect(screen.getByText("a fox in the snow")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Choosing the best workflow");
  });
});
