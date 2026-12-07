/**
 * App UI kit. Feature code imports from '@/components/ui', never from '@base-ui/react'
 * (ESLint enforces this). Base UI gives behaviour and accessibility; the CSS modules
 * here give the look, using role tokens from global.css only.
 */
export { Dialog, DialogClose, DialogFooter } from './Dialog';
export { Menu, MenuItem, MenuSeparator } from './Menu';
export { Tab, TabList, TabPanel, Tabs } from './Tabs';
export { Tooltip, TooltipProvider } from './Tooltip';
