import assert from "node:assert/strict";
import test from "node:test";
import { buildSceneImagePrompt } from "../lib/character/image-prompts";

const cases = [
  ["입사 첫날, 대표가 전 남친", "첫 임원회의에서 전 남친이 대표석에서 고개를 들었다."],
  ["내 회사를 사러 온 전 약혼녀", "인수 계약서 위에 파혼 때 돌려준 반지가 놓여 있다."],
  ["유언장에 적힌 전 연인의 이름", "변호사가 공동상속인의 이름을 읽자 문이 열렸다."],
  ["마지막 체크인에 나타난 그녀", "해인이 닫히려는 문틈을 손으로 막았다."],
  ["밤에만 열리는 시장의 계약", "아린이 기억 장부를 덮고 나를 바라봤다."],
] as const;

test("five conversation cases produce ordinary, natural, safety-bounded photo prompts", () => {
  const prompts = cases.map(([worldPremise, scene], index) => buildSceneImagePrompt({
    characterName: "테스트 캐릭터",
    visualSpec: { hair: "dark hair", adult: true },
    worldPremise,
    scene,
    compositionKey: `case-${index}`,
  }));

  assert.equal(prompts.length, 5);
  for (const prompt of prompts) {
    assert.match(prompt, /natural observational photograph/);
    assert.match(prompt, /exact emotional stakes of this conversation/);
    assert.match(prompt, /Do not substitute an unrelated generic cafe/);
    assert.match(prompt, /new canonical plot fact/);
    assert.match(prompt, /no legible letters, numbers, timestamps, room numbers/);
    assert.match(prompt, /visible skin pores/);
    assert.match(prompt, /35mm or phone-camera field of view/);
    assert.match(prompt, /avoid HDR, glow, glossy highlights/);
    assert.match(prompt, /stylish opaque clothing/);
    assert.match(prompt, /opaque garments with secure coverage/);
    assert.match(prompt, /secure coverage of breasts and pelvis/);
    assert.match(prompt, /No visible underwear/);
    assert.match(prompt, /Never default every person to the same ethnicity/);
    assert.doesNotMatch(prompt, /intimate eye contact/);
    assert.doesNotMatch(prompt, /cinematic lighting/);
  }
  assert.ok(new Set(prompts).size >= 5);
});


test("illustrated characters retain their style while adult fashion stays non-explicit", () => {
  const prompt = buildSceneImagePrompt({ characterName: "유진", visualSpec: { age: 32 }, worldPremise: "녹음기를 든 유진", scene: "복도에서 말을 건넨다.", compositionKey: "illustrated", renderingStyle: "illustration" });
  assert.match(prompt, /Do not turn an illustrated character into a photograph/);
  assert.match(prompt, /bare shoulders, collarbones, tasteful necklines/);
  assert.match(prompt, /No visible underwear, nipples, genitals, nudity/);
  assert.doesNotMatch(prompt, /natural observational photograph|35mm or phone-camera|visible skin pores/);
});
