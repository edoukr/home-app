"use client";

/** "Add first task": scroll to the task list and put the cursor in its field (opens the keyboard). */
export function FirstTaskLink() {
  return (
    <a
      className="toast-btn"
      href="#list-task"
      onClick={(ev) => {
        const field = document.querySelector<HTMLInputElement>('[data-testid="list-task"] input[name="text"]');
        if (!field) return;
        ev.preventDefault();
        field.focus();
        field.scrollIntoView({ block: "center" });
      }}
    >
      הוספת משימה ראשונה
    </a>
  );
}
