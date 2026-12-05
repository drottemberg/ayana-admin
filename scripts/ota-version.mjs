export function compareVersions(left, right) {
  const parse = (value) => {
    if (typeof value !== "string" || !/^[0-9]+(?:\.[0-9]+){1,2}$/.test(value))
      return null;
    return value.split(".").map(Number);
  };
  const a = parse(left);
  const b = parse(right);
  if (!a || !b) return null;
  for (let index = 0; index < 3; index++) {
    const difference = (a[index] || 0) - (b[index] || 0);
    if (difference !== 0) return Math.sign(difference);
  }
  return 0;
}
