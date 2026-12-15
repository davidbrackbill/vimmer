const dark = {
  base00: "#20271A",
  base01: "#293222",
  base02: "#3C4A25",
  base03: "#8C997F",
  base04: "#A6B399",
  base05: "#D6DDCD",
  base06: "#F4F8EA",
  base07: "#FAFCF6",
  base08: "#F3A59F",
  base0A: "#E9D16F",
  base0B: "#C7FF00",
};

export function editorThemeCss() {
  const variables = Object.entries(dark)
    .map(([slot, value]) => `--${slot.toLowerCase()}:${value};`)
    .join("");
  return `.visimer-editor{${variables}}`;
}

export function themeConfig() {
  return {
    theme: "base",
    themeVariables: {
      darkMode: true,
      fontFamily: '"Inter", sans-serif',
      background: dark.base00,
      textColor: dark.base05,
      primaryColor: dark.base01,
      primaryTextColor: dark.base05,
      primaryBorderColor: dark.base03,
      mainBkg: dark.base01,
      nodeBorder: dark.base03,
      nodeTextColor: dark.base05,
      secondaryColor: dark.base02,
      secondaryTextColor: dark.base06,
      secondaryBorderColor: dark.base04,
      tertiaryColor: dark.base01,
      tertiaryTextColor: dark.base05,
      tertiaryBorderColor: dark.base03,
      lineColor: dark.base04,
      defaultLinkColor: dark.base04,
      edgeLabelBackground: dark.base00,
      clusterBkg: dark.base01,
      clusterBorder: dark.base03,
      titleColor: dark.base06,
      actorBkg: dark.base01,
      actorTextColor: dark.base05,
      actorBorder: dark.base03,
      actorLineColor: dark.base04,
      signalColor: dark.base04,
      signalTextColor: dark.base05,
      labelBoxBkgColor: dark.base01,
      labelBoxBorderColor: dark.base03,
      labelTextColor: dark.base05,
      loopTextColor: dark.base05,
      activationBkgColor: dark.base02,
      activationBorderColor: dark.base04,
      noteBkgColor: dark.base02,
      noteBorderColor: dark.base0A,
      noteTextColor: dark.base06,
      taskTextColor: dark.base05,
      taskTextOutsideColor: dark.base05,
      taskTextLightColor: dark.base05,
      taskBkgColor: dark.base02,
      taskBorderColor: dark.base04,
      gridColor: dark.base03,
    },
  };
}
