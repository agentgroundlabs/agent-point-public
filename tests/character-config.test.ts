import assert from "node:assert/strict";
import test from "node:test";
import { getCharacterConfig } from "../lib/character/config";

test("character defaults route chat to Luna with Sol fallback", () => {
  const previous = {
    text: process.env.OPENAI_TEXT_MODEL,
    fallback: process.env.OPENAI_TEXT_FALLBACK_MODEL,
    world: process.env.OPENAI_WORLD_MODEL,
    vision: process.env.OPENAI_VISION_MODEL,
  };

  delete process.env.OPENAI_TEXT_MODEL;
  delete process.env.OPENAI_TEXT_FALLBACK_MODEL;
  delete process.env.OPENAI_WORLD_MODEL;
  delete process.env.OPENAI_VISION_MODEL;

  try {
    const config = getCharacterConfig();
    assert.equal(config.textModel, "gpt-6-luna");
    assert.equal(config.textFallbackModel, "gpt-6.1-sol");
    assert.equal(config.worldModel, "gpt-6.1-sol");
    assert.equal(config.visionModel, "gpt-6-luna");
    assert.equal(config.imageModel, "gpt-image-2.5-sunburst");
    assert.equal(config.imageSceneModel, "gpt-image-2.5-sunburst");
  } finally {
    restore("OPENAI_TEXT_MODEL", previous.text);
    restore("OPENAI_TEXT_FALLBACK_MODEL", previous.fallback);
    restore("OPENAI_WORLD_MODEL", previous.world);
    restore("OPENAI_VISION_MODEL", previous.vision);
  }
});

test("character model overrides remain controllable and avoid retrying the same model", () => {
  const previousText = process.env.OPENAI_TEXT_MODEL;
  const previousFallback = process.env.OPENAI_TEXT_FALLBACK_MODEL;
  process.env.OPENAI_TEXT_MODEL = "custom-model";
  process.env.OPENAI_TEXT_FALLBACK_MODEL = "custom-model";

  try {
    const config = getCharacterConfig();
    assert.equal(config.textModel, "custom-model");
    assert.equal(config.textFallbackModel, undefined);
  } finally {
    restore("OPENAI_TEXT_MODEL", previousText);
    restore("OPENAI_TEXT_FALLBACK_MODEL", previousFallback);
  }
});

function restore(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
