'use client';

import { useState } from 'react';

import { Tab, TabList, TabPanel, Tabs } from '@/components/ui';
import { usesApi } from '@/lib/http';
import { useCurrentUser } from '@/lib/session';
import { isAdmin } from '@/lib/users';

import styles from './admin.module.css';
import { AuditTab } from './AuditTab';
import { CoverPanel } from './CoverPanel';
import { LocationsTab } from './LocationsTab';
import { UsersTab } from './UsersTab';

type AdminTab = 'users' | 'locations' | 'cover' | 'audit';

/** Admin screen: users, the location tree, leave cover and the audit log. */
export function AdminPage() {
  const me = useCurrentUser();
  const [tab, setTab] = useState<AdminTab>(usesApi ? 'users' : 'locations');
  const scope = me.grants.map((g) => g.name).join(', ');

  if (!isAdmin(me)) {
    return (
      <main className={styles.page}>
        <h1>Admin</h1>
        <p className="ui-muted">Only admins can open this page.</p>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <div className={styles.head}>
        <div>
          <h1>Admin</h1>
          <p className="ui-muted">{usesApi ? `You manage: ${scope}` : 'Browser-only demo: users, leave cover and the audit log need the API.'}</p>
        </div>
      </div>
      <div className={styles.tabs}>
        <Tabs value={tab} onValueChange={setTab}>
          <TabList label="Admin sections">
            {usesApi && <Tab value="users">Users</Tab>}
            <Tab value="locations">Locations</Tab>
            {usesApi && <Tab value="cover">Leave cover</Tab>}
            {usesApi && <Tab value="audit">Audit log</Tab>}
          </TabList>
          {usesApi && (
            <TabPanel value="users">
              <UsersTab />
            </TabPanel>
          )}
          <TabPanel value="locations">
            <LocationsTab />
          </TabPanel>
          {usesApi && (
            <TabPanel value="cover">
              <CoverPanel />
            </TabPanel>
          )}
          {usesApi && (
            <TabPanel value="audit">
              <AuditTab />
            </TabPanel>
          )}
        </Tabs>
      </div>
    </main>
  );
}
