import { relations } from 'drizzle-orm';
import { establishmentMembers, sessions, users } from './auth';
import { auditLogs } from './audit-logs';
import { captureRequests } from './capture-requests';
import { establishments } from './establishments';
import { deliveries, deliveryDrivers, deliveryZones } from './delivery';
import { loyaltyAccounts, loyaltyTransactions } from './growth';
import { apiKeys, subscriptions } from './platform';
import { menuCategories, menuItems } from './menu';
import {
  cashRegisterSessions,
  inventoryItems,
  inventoryMovements,
  staffShifts,
} from './operations';
import { immersiveSpaces, spatialPins } from './spatial';
import { notificationLogs } from './notifications';
import { orderItems, orders } from './orders';
import { paymentTransactions } from './payments';
import { bookableResources, reservations } from './reservations';
import { reviews } from './reviews';
import { hotspots, scenes, tours } from './tours';

export const establishmentsRelations = relations(establishments, ({ many }) => ({
  members: many(establishmentMembers),
  tours: many(tours),
  scenes: many(scenes),
  hotspots: many(hotspots),
  captureRequests: many(captureRequests),
  auditLogs: many(auditLogs),
  menuCategories: many(menuCategories),
  menuItems: many(menuItems),
  orders: many(orders),
  bookableResources: many(bookableResources),
  reservations: many(reservations),
  paymentTransactions: many(paymentTransactions),
  notificationLogs: many(notificationLogs),
  reviews: many(reviews),
  deliveryZones: many(deliveryZones),
  deliveryDrivers: many(deliveryDrivers),
  deliveries: many(deliveries),
  immersiveSpaces: many(immersiveSpaces),
  spatialPins: many(spatialPins),
  inventoryItems: many(inventoryItems),
  inventoryMovements: many(inventoryMovements),
  cashRegisterSessions: many(cashRegisterSessions),
  staffShifts: many(staffShifts),
  loyaltyAccounts: many(loyaltyAccounts),
  loyaltyTransactions: many(loyaltyTransactions),
  apiKeys: many(apiKeys),
  subscriptions: many(subscriptions),
}));

export const usersRelations = relations(users, ({ many }) => ({
  memberships: many(establishmentMembers),
  sessions: many(sessions),
}));

export const establishmentMembersRelations = relations(
  establishmentMembers,
  ({ one }) => ({
    establishment: one(establishments, {
      fields: [establishmentMembers.establishmentId],
      references: [establishments.id],
    }),
    user: one(users, {
      fields: [establishmentMembers.userId],
      references: [users.id],
    }),
  })
);

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, {
    fields: [sessions.userId],
    references: [users.id],
  }),
  activeEstablishment: one(establishments, {
    fields: [sessions.activeEstablishmentId],
    references: [establishments.id],
  }),
}));

export const toursRelations = relations(tours, ({ one, many }) => ({
  establishment: one(establishments, {
    fields: [tours.establishmentId],
    references: [establishments.id],
  }),
  scenes: many(scenes),
}));

export const scenesRelations = relations(scenes, ({ one, many }) => ({
  establishment: one(establishments, {
    fields: [scenes.establishmentId],
    references: [establishments.id],
  }),
  tour: one(tours, {
    fields: [scenes.tourId],
    references: [tours.id],
  }),
  outgoingHotspots: many(hotspots, { relationName: 'sceneHotspots' }),
  incomingHotspots: many(hotspots, { relationName: 'targetSceneHotspots' }),
}));

export const hotspotsRelations = relations(hotspots, ({ one }) => ({
  establishment: one(establishments, {
    fields: [hotspots.establishmentId],
    references: [establishments.id],
  }),
  scene: one(scenes, {
    fields: [hotspots.sceneId],
    references: [scenes.id],
    relationName: 'sceneHotspots',
  }),
  targetScene: one(scenes, {
    fields: [hotspots.targetSceneId],
    references: [scenes.id],
    relationName: 'targetSceneHotspots',
  }),
}));

export const menuCategoriesRelations = relations(
  menuCategories,
  ({ one, many }) => ({
    establishment: one(establishments, {
      fields: [menuCategories.establishmentId],
      references: [establishments.id],
    }),
    items: many(menuItems),
  })
);

export const menuItemsRelations = relations(menuItems, ({ one }) => ({
  establishment: one(establishments, {
    fields: [menuItems.establishmentId],
    references: [establishments.id],
  }),
  category: one(menuCategories, {
    fields: [menuItems.categoryId],
    references: [menuCategories.id],
  }),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  establishment: one(establishments, {
    fields: [orders.establishmentId],
    references: [establishments.id],
  }),
  customer: one(users, {
    fields: [orders.customerUserId],
    references: [users.id],
  }),
  items: many(orderItems),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
  menuItem: one(menuItems, {
    fields: [orderItems.menuItemId],
    references: [menuItems.id],
  }),
}));

export const bookableResourcesRelations = relations(
  bookableResources,
  ({ one, many }) => ({
    establishment: one(establishments, {
      fields: [bookableResources.establishmentId],
      references: [establishments.id],
    }),
    scene: one(scenes, {
      fields: [bookableResources.sceneId],
      references: [scenes.id],
    }),
    reservations: many(reservations),
  })
);

export const reservationsRelations = relations(reservations, ({ one }) => ({
  establishment: one(establishments, {
    fields: [reservations.establishmentId],
    references: [establishments.id],
  }),
  resource: one(bookableResources, {
    fields: [reservations.resourceId],
    references: [bookableResources.id],
  }),
  customer: one(users, {
    fields: [reservations.customerUserId],
    references: [users.id],
  }),
}));

export const reviewsRelations = relations(reviews, ({ one }) => ({
  establishment: one(establishments, {
    fields: [reviews.establishmentId],
    references: [establishments.id],
  }),
  author: one(users, {
    fields: [reviews.authorUserId],
    references: [users.id],
  }),
}));

export const deliveryZonesRelations = relations(
  deliveryZones,
  ({ one, many }) => ({
    establishment: one(establishments, {
      fields: [deliveryZones.establishmentId],
      references: [establishments.id],
    }),
    deliveries: many(deliveries),
  })
);

export const deliveryDriversRelations = relations(
  deliveryDrivers,
  ({ one, many }) => ({
    establishment: one(establishments, {
      fields: [deliveryDrivers.establishmentId],
      references: [establishments.id],
    }),
    user: one(users, {
      fields: [deliveryDrivers.userId],
      references: [users.id],
    }),
    deliveries: many(deliveries),
  })
);

export const deliveriesRelations = relations(deliveries, ({ one }) => ({
  establishment: one(establishments, {
    fields: [deliveries.establishmentId],
    references: [establishments.id],
  }),
  order: one(orders, {
    fields: [deliveries.orderId],
    references: [orders.id],
  }),
  zone: one(deliveryZones, {
    fields: [deliveries.zoneId],
    references: [deliveryZones.id],
  }),
  driver: one(deliveryDrivers, {
    fields: [deliveries.driverId],
    references: [deliveryDrivers.id],
  }),
}));

export const immersiveSpacesRelations = relations(
  immersiveSpaces,
  ({ one, many }) => ({
    establishment: one(establishments, {
      fields: [immersiveSpaces.establishmentId],
      references: [establishments.id],
    }),
    tour: one(tours, {
      fields: [immersiveSpaces.tourId],
      references: [tours.id],
    }),
    pins: many(spatialPins),
  })
);

export const spatialPinsRelations = relations(spatialPins, ({ one }) => ({
  establishment: one(establishments, {
    fields: [spatialPins.establishmentId],
    references: [establishments.id],
  }),
  space: one(immersiveSpaces, {
    fields: [spatialPins.spaceId],
    references: [immersiveSpaces.id],
  }),
  resource: one(bookableResources, {
    fields: [spatialPins.resourceId],
    references: [bookableResources.id],
  }),
  menuItem: one(menuItems, {
    fields: [spatialPins.menuItemId],
    references: [menuItems.id],
  }),
}));

export const inventoryItemsRelations = relations(
  inventoryItems,
  ({ one, many }) => ({
    establishment: one(establishments, {
      fields: [inventoryItems.establishmentId],
      references: [establishments.id],
    }),
    menuItem: one(menuItems, {
      fields: [inventoryItems.menuItemId],
      references: [menuItems.id],
    }),
    movements: many(inventoryMovements),
  })
);

export const inventoryMovementsRelations = relations(
  inventoryMovements,
  ({ one }) => ({
    establishment: one(establishments, {
      fields: [inventoryMovements.establishmentId],
      references: [establishments.id],
    }),
    item: one(inventoryItems, {
      fields: [inventoryMovements.itemId],
      references: [inventoryItems.id],
    }),
    actor: one(users, {
      fields: [inventoryMovements.actorUserId],
      references: [users.id],
    }),
  })
);

export const cashRegisterSessionsRelations = relations(
  cashRegisterSessions,
  ({ one }) => ({
    establishment: one(establishments, {
      fields: [cashRegisterSessions.establishmentId],
      references: [establishments.id],
    }),
    openedBy: one(users, {
      fields: [cashRegisterSessions.openedByUserId],
      references: [users.id],
    }),
    closedBy: one(users, {
      fields: [cashRegisterSessions.closedByUserId],
      references: [users.id],
    }),
  })
);

export const staffShiftsRelations = relations(staffShifts, ({ one }) => ({
  establishment: one(establishments, {
    fields: [staffShifts.establishmentId],
    references: [establishments.id],
  }),
  staffUser: one(users, {
    fields: [staffShifts.staffUserId],
    references: [users.id],
  }),
}));

export const loyaltyAccountsRelations = relations(
  loyaltyAccounts,
  ({ one, many }) => ({
    establishment: one(establishments, {
      fields: [loyaltyAccounts.establishmentId],
      references: [establishments.id],
    }),
    customerUser: one(users, {
      fields: [loyaltyAccounts.customerUserId],
      references: [users.id],
    }),
    transactions: many(loyaltyTransactions),
  })
);

export const loyaltyTransactionsRelations = relations(
  loyaltyTransactions,
  ({ one }) => ({
    establishment: one(establishments, {
      fields: [loyaltyTransactions.establishmentId],
      references: [establishments.id],
    }),
    account: one(loyaltyAccounts, {
      fields: [loyaltyTransactions.accountId],
      references: [loyaltyAccounts.id],
    }),
    order: one(orders, {
      fields: [loyaltyTransactions.orderId],
      references: [orders.id],
    }),
    reservation: one(reservations, {
      fields: [loyaltyTransactions.reservationId],
      references: [reservations.id],
    }),
    actor: one(users, {
      fields: [loyaltyTransactions.actorUserId],
      references: [users.id],
    }),
  })
);

export const apiKeysRelations = relations(apiKeys, ({ one }) => ({
  establishment: one(establishments, {
    fields: [apiKeys.establishmentId],
    references: [establishments.id],
  }),
  createdBy: one(users, {
    fields: [apiKeys.createdByUserId],
    references: [users.id],
  }),
}));

export const subscriptionsRelations = relations(subscriptions, ({ one }) => ({
  establishment: one(establishments, {
    fields: [subscriptions.establishmentId],
    references: [establishments.id],
  }),
}));


