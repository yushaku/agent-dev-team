import * as C from "../lib/charts.js";
import { fmt, widthOf, fig, topRows, hBars } from "../lib/charts.js";
const cRtkCmd = "#c-rtk-cmd";

export function renderRtkCommands() {
  const d = C.state.data.rtk;
  if (!d?.available) {
    return fig(cRtkCmd, { title: "RTK · Token tiết kiệm", body: "", empty: "Không có dữ liệu RTK." });
  }
  const byCmd = d.by_cmd || [];
  const W = widthOf(cRtkCmd);
  const { shown, more } = topRows(cRtkCmd, byCmd);
  fig(cRtkCmd, {
    title: "RTK · Token tiết kiệm",
    more,
    body: byCmd.length
      ? hBars({
          W,
          LW: 240,
          rowH: 24,
          rows: shown.map((x) => ({
            label: x.cmd,
            full: x.cmd,
            segs: [{ v: x.saved, color: "var(--green)", name: "Tiết kiệm" }],
            right: [{ t: fmt(x.saved) }, { t: x.pct + "%", color: "var(--subtext0)" }],
            tip: [x.cmd, x.n + " lệnh", "Tiết kiệm " + fmt(x.saved) + " (" + x.pct + "%)"],
          })),
          xTitle: "Token tiết kiệm",
          aria: "Thanh ngang token tiết kiệm theo lệnh",
        })
      : "",
  });
}
