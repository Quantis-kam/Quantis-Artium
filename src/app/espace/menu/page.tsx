import { redirect } from 'next/navigation';
import {
  MenuManager,
  type SerializedMenuCategory,
  type SerializedMenuItem,
} from '@/components/menu/MenuManager';
import { listEstablishmentMenu } from '@/db/repositories/menu';
import { getDictionary } from '@/i18n';
import { hasPermission } from '@/lib/auth/permissions';
import { getServerSession } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export default async function WorkspaceMenuPage() {
  const session = await getServerSession();
  if (!session) {
    redirect('/connexion');
  }

  const active = session.activeMembership;
  if (!active || !hasPermission(active.role, 'menu:read')) {
    redirect('/espace');
  }

  const dict = getDictionary('fr');
  const menu = await listEstablishmentMenu(active.establishmentId);
  const canWrite = hasPermission(active.role, 'menu:write');

  const serializedCategories: SerializedMenuCategory[] = menu.categories.map(
    (category) => ({
      ...category,
      createdAt: category.createdAt.toISOString(),
      updatedAt: category.updatedAt.toISOString(),
    })
  );

  const serializedItems: SerializedMenuItem[] = menu.items.map((item) => ({
    ...item,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  }));

  return (
    <MenuManager
      establishmentId={menu.establishment.id}
      establishmentSlug={menu.establishment.slug}
      establishmentName={menu.establishment.name}
      canWrite={canWrite}
      initialCategories={serializedCategories}
      initialItems={serializedItems}
      labels={dict.menuWorkspace}
    />
  );
}

