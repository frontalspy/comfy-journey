// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { RoutingRow } from "./RoutingRow";

afterEach(cleanup);

const renderRow = (count: number) =>
  render(
    <ul>
      <RoutingRow prompt="a fox in the snow" count={count} ratio={1} />
    </ul>,
  );

describe("RoutingRow", () => {
  it("shows the prompt and announces that a workflow is being chosen", () => {
    renderRow(1);
    expect(screen.getByText("a fox in the snow")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Choosing the best workflow");
  });

  it("has as many tiles as the run will make", () => {
    renderRow(4);
    expect(screen.getAllByText("Getting ready")).toHaveLength(4);
    cleanup();
    renderRow(0);
    expect(screen.getAllByText("Getting ready")).toHaveLength(1);
  });
});
