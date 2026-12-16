// Test game setup and poster rendering. Copy for new menu controls.
import { render, screen, fireEvent } from "@testing-library/react";
import { Game } from "./Game";
import { Poster } from "./Artwork";

it("lets hosts select all difficulties and limits match length", () => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  render(<Game />);
  fireEvent.click(screen.getByText("Multiplayer"));
  for (const name of ["easy", "medium", "hard"]) {
    const button = screen.getByText(name);
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
  }
  const more = screen.getByLabelText("More rounds");
  for (let i = 0; i < 7; i++) fireEvent.click(more);
  expect(more).toBeDisabled();
  const less = screen.getByLabelText("Fewer rounds");
  for (let i = 0; i < 9; i++) fireEvent.click(less);
  expect(less).toBeDisabled();
});
it("overlays the reference without changing submitted shapes", () => {
  const piece = { kind: "circle", text: "", x: 20, y: 10, w: 120, h: 120, color: "Ink" };
  const { container } = render(<Poster pieces={[piece]} palette={{ Ink: "black" }} overlay={[{ ...piece, x: 80 }]} opacity={65} />);
  expect(container.querySelector("circle")).toHaveAttribute("cx", "80");
  expect(container.querySelector("g")).toHaveAttribute("opacity", "0.65");
});
