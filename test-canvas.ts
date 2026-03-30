
import { createCanvas } from "./src/canvas-factory.js";

async function test() {
  try {
    console.log("Attempting to create canvas...");
    const canvas = await createCanvas(100, 100);
    console.log("Canvas created successfully!");
    console.log("Canvas type:", canvas.constructor.name);
    const ctx = canvas.getContext("2d");
    console.log("Context obtained.");
    ctx.fillStyle = "red";
    ctx.fillRect(0, 0, 50, 50);
    console.log("Drawing test passed.");
  } catch (err) {
    console.error("Test failed:", err);
  }
}

test();
