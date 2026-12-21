import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import { IconCloseOutline16 } from "./icons/index.js";
import css from './Modal.module.css';
/**
 * Render a centered, body-portaled modal over a blurred page mask.
 * @param props.open - whether the dialog is showing.
 * @param props.onClose - Escape or mask click.
 * @param props.title - dialog heading (aria-label in every mode).
 * @param props.closeLabel - localized accessible close-button label.
 * @param props.description - optional supporting sentence under the title.
 * @param props.children - body (inputs, etc.).
 * @param props.footer - action row (Cancel / Create).
 * @param props.contentClassName - optional class for a scrollable content region.
 * @param props.headless - render children directly in the card (no default
 * header/close/body chrome); mask, card, Escape, and aria-label remain.
 * @returns null when closed; otherwise the overlay tree.
 */
/** Included in the original Modal and Settings modules by the checked importer. */
function useRoveDialogFocus(open, onClose) {
    const ref = useRef(null);
    const close = useRef(onClose);
    const previous = useRef(document.activeElement);
    const wasOpen = useRef(false);
    close.current = onClose;
    if (open && !wasOpen.current)
        previous.current = document.activeElement;
    wasOpen.current = open;
    useEffect(() => {
        const node = ref.current;
        if (!open || !node)
            return;
        const restore = previous.current;
        const visible = (element) => element.getClientRects().length > 0
            && getComputedStyle(element).visibility === 'visible' && !element.closest('[inert]');
        // Portaled nested dialogs occur after their owner in the original tree.
        // Native dialogs participate as well, keeping their browser-owned behavior.
        const top = () => Array.from(document.querySelectorAll('[role="dialog"][aria-modal="true"], dialog[open]'))
            .filter(visible).at(-1) === node;
        const controls = () => Array.from(node.querySelectorAll('button, input, select, textarea, a[href], summary, iframe, [tabindex], [contenteditable="true"]'))
            .filter(element => (element.tabIndex >= 0 || element.isContentEditable && !element.hasAttribute('tabindex')) && !element.matches(':disabled') && visible(element));
        const enter = () => (controls()[0] ?? node).focus();
        if (top() && !node.contains(document.activeElement))
            enter();
        const focus = (event) => {
            if (top() && event.target instanceof Node && !node.contains(event.target))
                enter();
        };
        const key = (event) => {
            if (!top() || event.defaultPrevented || event.isComposing || event.keyCode === 229)
                return;
            if (event.key === 'Escape') {
                // The original Menu handles its own Escape and returns to its trigger.
                if (Array.from(node.querySelectorAll('[role="menu"]')).some(visible))
                    return;
                event.preventDefault();
                event.stopImmediatePropagation();
                close.current();
            }
            else if (event.key === 'Tab') {
                const items = controls(), current = document.activeElement;
                if (!items.length || !items.includes(current) || (event.shiftKey ? current === items[0] : current === items.at(-1))) {
                    event.preventDefault();
                    (event.shiftKey ? items.at(-1) ?? node : items[0] ?? node).focus();
                }
            }
        };
        document.addEventListener('focusin', focus);
        document.addEventListener('keydown', key);
        return () => {
            document.removeEventListener('focusin', focus);
            document.removeEventListener('keydown', key);
            queueMicrotask(() => {
                if (!node.isConnected && restore instanceof HTMLElement && restore.isConnected && !restore.closest('[inert]'))
                    restore.focus();
            });
        };
    }, [open]);
    return ref;
}

export function Modal({ open, onClose, title, closeLabel, description, children, footer, className, contentClassName, headless = false, }) {
    const dialogRef = useRoveDialogFocus(open, onClose);
    if (!open)
        return null;
    return createPortal((_jsxs("div", { className: css.root, role: "presentation", children: [_jsx("div", { className: css.mask, "aria-hidden": "true", onClick: onClose }), _jsx("div", { className: clsx(css.dialog, className), ref: dialogRef, tabIndex: -1, role: "dialog", "aria-modal": "true", "aria-label": title, children: headless
                    ? children
                    : (_jsxs(_Fragment, { children: [_jsxs("div", { className: clsx(css.content, contentClassName), children: [_jsxs("div", { className: css.header, children: [_jsx("h2", { className: css.title, children: title }), _jsx("button", { type: "button", className: css.close, "aria-label": closeLabel, onClick: onClose, children: _jsx(IconCloseOutline16, { size: 14 }) })] }), description !== undefined && description !== '' && (_jsx("p", { className: css.description, children: description })), children !== undefined && _jsx("div", { className: css.body, children: children })] }), footer !== undefined && _jsx("div", { className: css.footer, children: footer })] })) })] })), document.body);
}
//# sourceMappingURL=Modal.js.map