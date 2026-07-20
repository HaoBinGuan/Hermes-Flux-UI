import { Navigate, Route, Routes } from "react-router-dom";
import { DevCenter } from "./pages/DevCenter.js";
import { Observatory } from "./pages/Observatory.js";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/devcenter" replace />} />
      <Route path="/devcenter" element={<DevCenter />} />
      <Route path="/observatory" element={<Observatory />} />
    </Routes>
  );
}
