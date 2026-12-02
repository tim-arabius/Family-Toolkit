import { Route, Routes } from "react-router";
import { ListLayout } from "./listContext";
import { ListsScreen } from "./screens/ListsScreen";
import { ListScreen } from "./screens/ListScreen";
import { AddScreen } from "./screens/AddScreen";
import { ItemScreen } from "./screens/ItemScreen";
import { StaplesScreen } from "./screens/StaplesScreen";
import { NewListScreen, SettingsScreen } from "./screens/SettingsScreen";
import { DoneScreen } from "./screens/DoneScreen";

/**
 * Shared shopping lists, mainly for the weekly shop: weekly staples come back by themselves,
 * quick add learns from what you buy, items group by aisle, and lists are shared with whoever
 * you pick. Data: lists/{listId}/{items,staples,history}; see shared/src/shopping.ts.
 */
export default function ShoppingTool() {
  return (
    <Routes>
      <Route index element={<ListsScreen />} />
      <Route path="new" element={<NewListScreen />} />
      <Route path="l/:listId" element={<ListLayout />}>
        <Route index element={<ListScreen />} />
        <Route path="add" element={<AddScreen />} />
        <Route path="item/:itemId" element={<ItemScreen />} />
        <Route path="staples" element={<StaplesScreen />} />
        <Route path="settings" element={<SettingsScreen />} />
        <Route path="done" element={<DoneScreen />} />
      </Route>
    </Routes>
  );
}
