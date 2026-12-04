// Стандартная библиотека шаблонов. Геометрия — на языке шаблонов (см. core.js / справку в редакторе).
// Базис: u — направление элемента, v — ось засечки, w — второе направление (отвод, ответвление),
// vw — ось засечки второго направления, x/y/z — оси схемы (0°, 30°, вверх). L, L2 — длины на схеме, мм.
(function (V) {
  const size = (def) => ({ k: "size", label: "Сечение", def: def || "600x300" });

  V.DEFAULT_TEMPLATES = [
    {
      id: "duct", name: "Звено воздуховода", cat: "Трасса", dirs: 1, L: 12, chain: true,
      params: [size(), { k: "len", label: "Длина, мм", def: "1250" }],
      spec: { on: true, name: "Воздуховод", area: "duct", std: 1250 },
      dsl: [
        "line 0 ; L*u duct",
        "tick 0",
        "tick L*u",
        "port a 0 -u",
        "port b L*u u",
      ].join("\n"),
    },
    {
      id: "duct-short", name: "Звено св.фл. (короткое)", cat: "Трасса", dirs: 1, L: 7, chain: true,
      params: [size(), { k: "len", label: "Длина, мм", def: "650" }],
      spec: { on: true, name: "Воздуховод", area: "duct", std: 1250 },
      dsl: [
        "line 0 ; L*u duct",
        "tick 0",
        "tick L*u",
        "port a 0 -u",
        "port b L*u u",
      ].join("\n"),
    },
    {
      id: "riser", name: "Стояк (Т на конце)", cat: "Трасса", dirs: 1, L: 6, dir: 90,
      params: [size(), { k: "len", label: "Длина, мм", def: "1250" }],
      spec: { on: true, name: "Воздуховод", area: "duct", std: 1250 },
      dsl: [
        "line 0 ; L*u duct",
        "tick L*u axis=x",
        "port a 0 -u",
      ].join("\n"),
    },
    {
      id: "gap", name: "Разрыв (повтор звеньев)", cat: "Трасса", dirs: 1, L: 14, chain: true,
      params: [{ k: "count", label: "Подпись над разрывом", def: "" }],
      spec: { on: false },
      dsl: [
        "line 0 ; L*u ink dash",
        "text L/2*u+1.5*z \"{count}\" size=3.5 anchor=middle",
        "port a 0 -u",
        "port b L*u u",
      ].join("\n"),
    },
    {
      id: "elbow", name: "Отвод", cat: "Фасонные", dirs: 2, L: 4, L2: 4,
      params: [size(), { k: "angle", label: "Угол, °", def: "90" }],
      spec: { on: true, name: "Отвод {angle}°", area: "elbow" },
      dsl: [
        "line 0 ; L*u ; L*u+L2*w duct",
        "tick 0",
        "tick L*u+L2*w axis=vw",
        "port a 0 -u",
        "port b L*u+L2*w w",
      ].join("\n"),
    },
    {
      id: "tee", name: "Тройник", cat: "Фасонные", dirs: 2, L: 10, L2: 5, pivot: "L/2*u",
      params: [size(), { k: "size2", label: "Ответвление", def: "300x200" }, { k: "len", label: "Длина, мм", def: "1250" }, { k: "len2", label: "Ответвление, мм", def: "100" }],
      spec: { on: true, name: "Тройник", area: "tee", sizeFmt: "{size}/{size2}/{size}" },
      dsl: [
        "line 0 ; L*u duct",
        "line L/2*u ; L/2*u+L2*w duct",
        "tick 0",
        "tick L*u",
        "tick L/2*u+L2*w axis=vw",
        "port a 0 -u",
        "port c L/2*u+L2*w w",
        "port b L*u u",
      ].join("\n"),
    },
    {
      id: "cross", name: "Крестовина", cat: "Фасонные", dirs: 2, L: 10, L2: 5, pivot: "L/2*u",
      params: [size(), { k: "size2", label: "Ответвления", def: "300x200" }],
      spec: { on: true, name: "Крестовина", area: "none", sizeFmt: "{size}/{size2}" },
      dsl: [
        "line 0 ; L*u duct",
        "line L/2*u-L2*w ; L/2*u+L2*w duct",
        "tick 0",
        "tick L*u",
        "tick L/2*u+L2*w axis=vw",
        "tick L/2*u-L2*w axis=vw",
        "port a 0 -u",
        "port c L/2*u+L2*w w",
        "port d L/2*u-L2*w -w",
        "port b L*u u",
      ].join("\n"),
    },
    {
      id: "trans", name: "Переход", cat: "Фасонные", dirs: 1, L: 6, chain: true,
      params: [size("600x300"), { k: "size2", label: "Выход", def: "400x300" }, { k: "len", label: "Длина, мм", def: "350" }],
      spec: { on: true, name: "Переход", area: "trans", sizeFmt: "{size}/{size2}" },
      dsl: [
        "line 0 ; L*u duct",
        "poly 0 ; L*u+2.1*v ; L*u-2.1*v duct",
        "tick 0",
        "port a 0 -u",
        "port b L*u u",
      ].join("\n"),
    },
    {
      id: "insert", name: "Короткая вставка (КП, АВК)", cat: "Арматура", dirs: 1, L: 1.5, chain: true,
      params: [{ k: "mark", label: "Наименование", def: "КП-НО" }, size("500x500"), { k: "len", label: "Длина, мм", def: "250" }],
      spec: { on: true, name: "{mark}", area: "duct" },
      dsl: [
        "line 0 ; L*u duct",
        "tick 0",
        "tick L*u",
        "port a 0 -u",
        "port b L*u u",
      ].join("\n"),
    },
    {
      id: "damper-end", name: "Клапан на конце ветки", cat: "Арматура", dirs: 1, L: 4,
      params: [{ k: "mark", label: "Марка", def: "Сигмавент-120-НЗ(КЛ)" }, size("700x300")],
      spec: { on: true, name: "{mark}", area: "none" },
      dsl: [
        "# вторая засечка торца ветки",
        "tick 1.44*u",
        "# отвод к клапану вдоль оси засечки, за 4 мм до торца",
        "line -L*u ; -L*u+4*v duct",
        "tick -L*u+4*v axis=u",
        "# ромб клапана в горизонтальной плоскости",
        "poly -L*u+4*v+0.5*z-1*x ; -L*u+4*v+0.5*z+3*x ; -L*u+4*v+0.5*z+3*x+4*y ; -L*u+4*v+0.5*z-1*x+4*y duct fill=black",
        "port a 0 -u",
      ].join("\n"),
    },
    {
      id: "damper", name: "Клапан (ромб на трассе)", cat: "Арматура", dirs: 1, L: 4, chain: true,
      params: [{ k: "mark", label: "Марка", def: "Сигмавент-120-НЗ(КЛ)" }, size("700x300")],
      spec: { on: true, name: "{mark}", area: "none" },
      dsl: [
        "# ромб стоит на трассе: вход посередине одной стороны, выход — посередине противоположной.",
        "# Стороны идут вдоль трассы (u) и вдоль засечки (v): на трассе 30° — горизонталь и 30°, как в ДВ1а",
        "poly -2*v ; 2*v ; L*u+2*v ; L*u-2*v duct fill=black",
        "port a 0 -u",
        "port b L*u u",
      ].join("\n"),
    },
    {
      id: "label", name: "Надпись", cat: "Оформление", dirs: 1, L: 0,
      params: [{ k: "text", label: "Текст", def: "на кровлю" }, { k: "h", label: "Высота, мм", def: "5" }],
      spec: { on: false },
      dsl: "text 0 \"{text}\" size=h",
    },
    {
      id: "marker", name: "Буква перехода (а, б)", cat: "Оформление", dirs: 1, L: 0,
      params: [{ k: "text", label: "Буква", def: "а" }],
      spec: { on: false },
      dsl: "text 0 \"{text}\" size=5",
    },
    {
      id: "title", name: "Заголовок системы", cat: "Оформление", dirs: 1, L: 0,
      params: [{ k: "text", label: "Текст", def: "ДВ1а" }],
      spec: { on: false },
      dsl: "text 0 \"{text}\" size=6 anchor=middle",
    },
    {
      id: "level", name: "Отметка уровня", cat: "Оформление", dirs: 1, L: 12,
      params: [{ k: "text", label: "Отметка", def: "-2,925" }],
      spec: { on: false },
      dsl: [
        "poly 0 ; -1.2*x+2*z ; 1.2*x+2*z ink",
        "line 0 ; 0+2*z ink",
        "line -1.2*x+2*z ; L*x+2*z ink",
        "text 0.8*x+2.6*z \"{text}\" size=3",
      ].join("\n"),
    },
    {
      id: "dots", name: "Пунктирная связь", cat: "Оформление", dirs: 1, L: 40,
      params: [],
      spec: { on: false },
      dsl: "line 0 ; L*u ink dash",
    },
  ];
})(VSB);
