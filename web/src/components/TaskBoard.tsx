import { useEffect, useState } from 'react';
import { api, type TaskItem } from '../api/client';
import { PixelCard } from './PixelCard';

interface TaskBoardProps {
  projectId: string;
  refreshKey?: number;
}

export function TaskBoard({ projectId, refreshKey = 0 }: TaskBoardProps) {
  const [tasks, setTasks] = useState<TaskItem[]>([]);

  useEffect(() => {
    api
      .getTasks(projectId)
      .then((r) => setTasks(r.tasks))
      .catch(() => setTasks([]));
  }, [projectId, refreshKey]);

  if (tasks.length === 0) return null;

  return (
    <PixelCard title="MVP execution board">
      <ul className="task-board">
        {tasks.map((t) => (
          <li key={t.id} className={`task-board__item priority--${t.priority}`}>
            <span className="badge">{t.priority}</span>
            <div>
              <strong>{t.title}</strong>
              {t.description && <p className="task-board__desc">{t.description}</p>}
            </div>
          </li>
        ))}
      </ul>
    </PixelCard>
  );
}
