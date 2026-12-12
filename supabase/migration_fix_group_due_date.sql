-- Cleanup for a bug the due_date migration introduced: addTask was writing due_date
-- for EVERY new task, including a "break it down" step or Education session, where
-- it ended up holding that one step's own work day instead of the real deadline —
-- group steps already track their real deadline separately (group_due_date), and an
-- Education session's real deadline lives on its parent edu_items row. That
-- misleading value was showing up as the step's own due-date badge ("Due today")
-- instead of the actual assignment due date.
update tasks set due_date = null where due_date is not null and (group_id is not null or edu_id is not null);
