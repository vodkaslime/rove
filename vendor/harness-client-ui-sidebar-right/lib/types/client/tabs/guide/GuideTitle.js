import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import css from './GuideBody.module.css';
/**
 * The compass: a grey ring with the needle's rhombus pointing north-east.
 */
function CompassGlyph() {
    return (_jsxs("svg", { width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", className: css.titleIcon, children: [_jsx("circle", { cx: "8", cy: "8", r: "6", stroke: "var(--dsw-alias-label-tertiary)", strokeWidth: "1.4" }), _jsx("path", { d: "M 10.9 5.1 L 9.1 9.1 L 5.1 10.9 L 6.9 6.9 Z", fill: "var(--dsw-alias-label-tertiary)" })] }));
}
/**
 * The title as the chip and a floating panel's header show it.
 * @param props - the tab information hook.
 * @returns the compass followed by the tab's title text.
 */
export function GuideTitle({ useTabInfo }) {
    const { tab } = useTabInfo();
    return (_jsxs(_Fragment, { children: [_jsx(CompassGlyph, {}), tab.title] }));
}
//# sourceMappingURL=GuideTitle.js.map