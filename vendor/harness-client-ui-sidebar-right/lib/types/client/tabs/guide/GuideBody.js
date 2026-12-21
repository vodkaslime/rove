import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import css from './GuideBody.module.css';
/** One entry capsule: the contributing type's glyph and title. */
function EntryBox({ entry, onPick }) {
    const Icon = entry.icon;
    return (_jsxs("button", { type: "button", className: css.entry, "data-sidebar-right-guide-entry": entry.kind, onClick: () => { onPick(entry); }, children: [Icon !== undefined && _jsx("span", { className: css.entryIcon, children: _jsx(Icon, { size: 16 }) }), _jsx("span", { className: css.entryTitle, children: entry.title() })] }));
}
/** The shipped guide: the doors out of the column. */
function ShippedGuide({ entries, onPick }) {
    return (_jsx("div", { className: css.guide, "data-sidebar-right-guide": true, children: entries.map((entry, index) => _jsx(EntryBox, { entry: entry, onPick: onPick }, `${entry.kind}:${index}`)) }));
}
/** The guide tab's body, replaceable through its chain child. */
export function GuideBody({ useTabInfo, useGuideEntries, renderSlotChain }) {
    const { tab } = useTabInfo();
    const entries = useGuideEntries(entries => entries);
    const options = {
        hookContext: useTabInfo,
        fallback: (_jsx(ShippedGuide, { entries: entries, onPick: (entry) => { tab.actions.openTab(entry.kind, { replaceTab: true }); } })),
    };
    return renderSlotChain('sidebar.right.tab.guide', {}, options);
}
//# sourceMappingURL=GuideBody.js.map