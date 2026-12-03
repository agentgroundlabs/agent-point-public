export function isExplicitSceneImageRequest(content: string) {
  const normalized = content.replace(/\s+/g, " ").trim();
  return /(사진|셀카|지금\s*모습|어떻게\s*입었|뭐\s*입었).{0,18}(보여|보내|찍어)|((보여|보내|찍어).{0,18}(사진|셀카|모습))/.test(normalized);
}
