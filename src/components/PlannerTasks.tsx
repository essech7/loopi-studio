import { useState } from "react";
import { CalendarDays, CheckSquare } from "lucide-react";
import TodoList from "./TodoList";
import CalendarWorkspace from "./CalendarWorkspace";

export default function PlannerTasks() {
  const [tab, setTab] = useState<"todo" | "calendar">("todo");

  return (
    <section className="yarn-inventory">
      <header className="yarn-heading">
        <div>
          <span className="yarn-eyebrow">LOOPI STUDIO / PLANNER</span>
          <h1>Planner & to-do list</h1>
          <p>Quick personal tasks, linked studio work, completed history, and drag-and-drop scheduling.</p>
        </div>
      </header>

      <div className="yarn-tabs">
        <button className={tab === "todo" ? "active" : ""} onClick={() => setTab("todo")} type="button">
          <CheckSquare size={16} /> To-do list
        </button>
        <button className={tab === "calendar" ? "active" : ""} onClick={() => setTab("calendar")} type="button">
          <CalendarDays size={16} /> Calendar view
        </button>
      </div>

      {tab === "todo" ? (
        <div className="panel" style={{ padding: 22 }}>
          <TodoList />
        </div>
      ) : (
        <CalendarWorkspace />
      )}
    </section>
  );
}
