import type { WorkLocation } from '@app/shared';
import { RowActions } from '@/components/RowActions';
import { TableScroll } from '@/components/TableScroll';

export function WorkLocationTable({
  locations,
  onEdit,
  onDelete,
}: {
  locations: WorkLocation[];
  onEdit: (location: WorkLocation) => void;
  onDelete: (location: WorkLocation) => void;
}) {
  return (
    <TableScroll label="Work location list">
      <thead>
        <tr>
          <th scope="col">Name</th>
          <th scope="col">Latitude</th>
          <th scope="col">Longitude</th>
          <th scope="col">Radius</th>
          <th scope="col">
            <span className="sr-only">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {locations.map((location) => (
          <tr key={location.id}>
            <td className="min-w-32 [overflow-wrap:anywhere]">{location.name}</td>
            <td>{location.latitude}</td>
            <td>{location.longitude}</td>
            <td className="whitespace-nowrap">{location.radiusMeters} m</td>
            <td>
              <RowActions
                name={location.name}
                onEdit={() => onEdit(location)}
                onDelete={() => onDelete(location)}
              />
            </td>
          </tr>
        ))}
      </tbody>
    </TableScroll>
  );
}
