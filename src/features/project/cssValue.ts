export const cssNumber = (style: CSSStyleDeclaration, name: string) => {
  const value = Number.parseFloat(style.getPropertyValue(name));
  return Number.isFinite(value) ? value : 0;
};

export const cssDuration = (style: CSSStyleDeclaration, name: string) => {
  const value = style.getPropertyValue(name).trim();
  const amount = Number.parseFloat(value);
  if (!Number.isFinite(amount)) return 0;
  return value.endsWith('ms') ? amount : amount * 1000;
};
