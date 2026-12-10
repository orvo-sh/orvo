// Mermaid derives colors with a hex-only color parser. Resolve Orvo's OKLCH
// tokens to sRGB, compositing translucent borders against the card surface.
const createMermaidConfig = (darkMode: boolean) => {
  const styles = getComputedStyle(document.documentElement);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d")!;
  const color = (token: string) => {
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = styles.getPropertyValue("--background").trim();
    context.fillRect(0, 0, 1, 1);
    context.fillStyle = styles.getPropertyValue("--card").trim();
    context.fillRect(0, 0, 1, 1);
    context.fillStyle = styles.getPropertyValue(`--${token}`).trim();
    context.fillRect(0, 0, 1, 1);
    return `#${Array.from(context.getImageData(0, 0, 1, 1).data)
      .slice(0, 3)
      .map((value) => value.toString(16).padStart(2, "0"))
      .join("")}`;
  };
  const foreground = color("foreground");
  const muted = color("muted");
  const border = color("border");
  const primary = color("primary");
  const card = color("card");
  const mutedForeground = color("muted-foreground");
  const fontFamily = `${styles.getPropertyValue("--font-sans").trim()}, sans-serif`;

  return {
    theme: "base" as const,
    look: "classic" as const,
    startOnLoad: false,
    securityLevel: "strict" as const,
    suppressErrorRendering: true,
    fontFamily,
    flowchart: {
      curve: "linear" as const,
      htmlLabels: false,
      useMaxWidth: true,
    },
    themeVariables: {
      darkMode,
      fontFamily,
      fontSize: "14px",
      background: card,
      primaryColor: muted,
      primaryTextColor: foreground,
      primaryBorderColor: border,
      secondaryColor: card,
      secondaryTextColor: foreground,
      secondaryBorderColor: border,
      tertiaryColor: muted,
      tertiaryTextColor: foreground,
      tertiaryBorderColor: border,
      textColor: foreground,
      lineColor: mutedForeground,
      mainBkg: muted,
      nodeBorder: border,
      clusterBkg: card,
      clusterBorder: border,
      edgeLabelBackground: card,
      titleColor: foreground,
      actorBkg: muted,
      actorBorder: border,
      actorTextColor: foreground,
      actorLineColor: mutedForeground,
      signalColor: mutedForeground,
      signalTextColor: foreground,
      labelBoxBkgColor: card,
      labelBoxBorderColor: border,
      labelTextColor: foreground,
      loopTextColor: foreground,
      activationBkgColor: muted,
      activationBorderColor: primary,
      noteBkgColor: muted,
      noteBorderColor: border,
      noteTextColor: foreground,
      cScale0: primary,
      cScale1: mutedForeground,
      cScale2: border,
      cScaleLabel0: color("primary-foreground"),
      cScaleLabel1: card,
      cScaleLabel2: foreground,
      pie1: primary,
      pie2: mutedForeground,
      pie3: border,
      pie4: muted,
      pieSectionTextColor: foreground,
      pieLegendTextColor: foreground,
      pieStrokeColor: card,
      taskBkgColor: muted,
      taskBorderColor: border,
      taskTextColor: foreground,
      taskTextOutsideColor: foreground,
      activeTaskBkgColor: primary,
      activeTaskBorderColor: primary,
      gridColor: border,
      doneTaskBkgColor: muted,
      doneTaskBorderColor: border,
      todayLineColor: primary,
      git0: primary,
      git1: mutedForeground,
      git2: border,
      xyChart: {
        backgroundColor: card,
        titleColor: foreground,
        xAxisLabelColor: mutedForeground,
        xAxisTitleColor: foreground,
        xAxisLineColor: border,
        xAxisTickColor: border,
        yAxisLabelColor: mutedForeground,
        yAxisTitleColor: foreground,
        yAxisLineColor: border,
        yAxisTickColor: border,
        plotColorPalette: `${primary},${mutedForeground},${border}`,
      },
    },
  };
};

export { createMermaidConfig };
