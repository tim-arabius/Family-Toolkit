import { Route, Routes } from "react-router";
import { TripLayout } from "./tripContext";
import { TripsScreen } from "./screens/TripsScreen";
import { NewTripScreen } from "./screens/NewTripScreen";
import { TripScreen } from "./screens/TripScreen";
import { TripDocsScreen } from "./screens/TripDocsScreen";
import { PeopleScreen } from "./screens/PeopleScreen";
import { AddItemScreen } from "./screens/AddItemScreen";
import { ItemScreen } from "./screens/ItemScreen";
import { PassesScreen } from "./screens/PassesScreen";
import { AddDocScreen } from "./screens/AddDocScreen";
import { DocScreen } from "./screens/DocScreen";
import { TripTodosScreen } from "./screens/TripTodosScreen";
import { TodoScreen } from "./screens/TodoScreen";
import { NewShopListScreen } from "./screens/NewShopListScreen";
import { JetlagScreen } from "./screens/JetlagScreen";
import { JetlagSetupScreen } from "./screens/JetlagSetupScreen";
import { JetlagAlertsScreen } from "./screens/JetlagAlertsScreen";
import { WalletScreen } from "./screens/WalletScreen";
import { WalletDocScreen } from "./screens/WalletDocScreen";
import { TravelSettingsScreen } from "./screens/TravelSettingsScreen";

/**
 * Trips (flights, trains, hotels, other) shared with travellers and planners, per-person
 * tickets and documents kept offline, a reusable document wallet with expiry alerts, and a
 * public follow link (FollowPage at /f/:token, outside this tool).
 * Data: trips/{tripId}/{items,docs}, wallet/{docId}, directory/{email}; see firestore.rules.
 */
export default function TravelTool() {
  return (
    <Routes>
      <Route index element={<TripsScreen />} />
      <Route path="new" element={<NewTripScreen />} />
      <Route path="wallet" element={<WalletScreen />} />
      <Route path="wallet/new" element={<WalletDocScreen />} />
      <Route path="wallet/:docId" element={<WalletDocScreen />} />
      <Route path="settings" element={<TravelSettingsScreen />} />
      <Route path="trip/:tripId" element={<TripLayout />}>
        <Route index element={<TripScreen />} />
        <Route path="docs" element={<TripDocsScreen />} />
        <Route path="todos" element={<TripTodosScreen />} />
        <Route path="todo/new" element={<TodoScreen />} />
        <Route path="todo/:todoId" element={<TodoScreen />} />
        <Route path="shoplist/new" element={<NewShopListScreen />} />
        <Route path="jetlag" element={<JetlagScreen />} />
        <Route path="jetlag/setup" element={<JetlagSetupScreen />} />
        <Route path="jetlag/alerts" element={<JetlagAlertsScreen />} />
        <Route path="people" element={<PeopleScreen />} />
        <Route path="add" element={<AddItemScreen />} />
        <Route path="item/:itemId" element={<ItemScreen />} />
        <Route path="item/:itemId/edit" element={<AddItemScreen />} />
        <Route path="item/:itemId/passes" element={<PassesScreen />} />
        <Route path="doc/new" element={<AddDocScreen />} />
        <Route path="doc/:docId" element={<DocScreen />} />
      </Route>
    </Routes>
  );
}
