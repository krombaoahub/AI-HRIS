import type { Department } from '@app/shared';
import { Plus } from 'lucide-react';
import { deleteDepartment, listDepartments } from '@/api/departments';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { Notices } from '@/components/Notices';
import { PageHeading } from '@/components/PageHeading';
import { ResourceView } from '@/components/ResourceView';
import { RowActions } from '@/components/RowActions';
import { TableScroll } from '@/components/TableScroll';
import { Button } from '@/components/ui/button';
import { useDialogs } from '@/hooks/useDialogs';
import { useResource } from '@/hooks/useResource';
import { DepartmentDialog } from './departments/DepartmentDialog';

type Open =
  | { kind: 'edit'; department: Department | null }
  | { kind: 'delete'; department: Department };

export function DepartmentsPage() {
  const departments = useResource(listDepartments, 'departments');
  const dialogs = useDialogs<Open>(departments.reload);
  const { dialog } = dialogs;

  return (
    <>
      <PageHeading title="Departments">
        <Button onClick={() => dialogs.open({ kind: 'edit', department: null })}>
          <Plus aria-hidden="true" />
          Add department
        </Button>
      </PageHeading>
      <Notices notice={dialogs.notice} />
      <ResourceView resource={departments}>
        {(list) =>
          list.length === 0 ? (
            <EmptyState message="No departments yet." />
          ) : (
            <TableScroll label="Department list">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Positions</th>
                  <th scope="col">Employees</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.map((department) => (
                  <tr key={department.id}>
                    <td className="[overflow-wrap:anywhere]">{department.name}</td>
                    <td className="[overflow-wrap:anywhere]">
                      {department.positions.join(', ') || 'None'}
                    </td>
                    <td>{department.employeeCount}</td>
                    <td>
                      <RowActions
                        name={department.name}
                        onEdit={() => dialogs.open({ kind: 'edit', department })}
                        onDelete={() => dialogs.open({ kind: 'delete', department })}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableScroll>
          )
        }
      </ResourceView>
      {dialog?.kind === 'edit' && (
        <DepartmentDialog
          department={dialog.department}
          close={dialogs.close}
          done={dialogs.done}
          notFound={dialogs.notFound}
        />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog
          title="Delete department?"
          description={`${dialog.department.name} will be removed.`}
          confirmLabel="Delete"
          onClose={dialogs.close}
          onNotFound={dialogs.notFound}
          onConfirm={async () => {
            await deleteDepartment(dialog.department.id);
            await dialogs.done('Department deleted.');
          }}
        />
      )}
    </>
  );
}
