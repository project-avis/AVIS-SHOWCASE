// Unity 编辑器把原始滑杆值映射为幂指数：raw>=0 → raw+1；raw<0 → -1/(raw-1)。
export function exposurePower(raw: number) {
  return raw >= 0 ? raw + 1 : -1 / (raw - 1);
}
