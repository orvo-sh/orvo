const resolve = (
  route: string,
  params?: Record<string, string | undefined>,
) => {
  let path = route.replace("/(dashboard)", "");
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) {
        path = path.replaceAll(`[${key}]`, encodeURIComponent(value));
      }
    }
  }
  return path;
};

export { resolve };
