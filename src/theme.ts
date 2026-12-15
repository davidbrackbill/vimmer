export function themeConfig(styles: CSSStyleDeclaration) {
  const color = (slot: string) => styles.getPropertyValue(`--${slot}`).trim();
  return {
    theme: "base",
    sequence: { diagramMarginX: 8, diagramMarginY: 8 },
    themeVariables: {
      darkMode: true,
      fontFamily: '"Inter", sans-serif',
      background: color("base00"),
      primaryColor: color("base01"),
      primaryTextColor: color("base05"),
      primaryBorderColor: color("base03"),
      secondaryColor: color("base02"),
      tertiaryColor: color("base01"),
      tertiaryTextColor: color("base05"),
      tertiaryBorderColor: color("base03"),
      lineColor: color("base04"),
      edgeLabelBackground: color("base00"),
      titleColor: color("base06"),
      actorLineColor: color("base04"),
      signalColor: color("base04"),
      activationBorderColor: color("base04"),
      noteBkgColor: color("base02"),
      noteBorderColor: color("base0a"),
      noteTextColor: color("base06"),
    },
  } as const;
}
