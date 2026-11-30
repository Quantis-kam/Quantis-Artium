import { z } from 'zod';

export const REVIEW_CONTEXTS = ['stay', 'dining', 'tour'] as const;
export type ReviewContextValue = (typeof REVIEW_CONTEXTS)[number];

export const createPublicReviewSchema = z.object({
  authorName: z
    .string()
    .trim()
    .min(2, 'Veuillez saisir votre nom (au moins 2 caractères).')
    .max(80, 'Le nom ne doit pas dépasser 80 caractères.'),
  rating: z
    .number({ message: 'La note doit être un nombre entier entre 1 et 5.' })
    .int('La note doit être un nombre entier entre 1 et 5.')
    .min(1, 'La note minimale est de 1 étoile.')
    .max(5, 'La note maximale est de 5 étoiles.'),
  visitContext: z
    .enum(REVIEW_CONTEXTS, {
      message: "Contexte de visite invalide ('stay', 'dining' ou 'tour').",
    })
    .default('dining'),
  comment: z
    .string()
    .trim()
    .min(10, 'Votre commentaire doit contenir au moins 10 caractères.')
    .max(1500, 'Votre commentaire ne doit pas dépasser 1500 caractères.'),
});

export type CreatePublicReviewInput = z.infer<typeof createPublicReviewSchema>;

export const moderateReviewSchema = z
  .object({
    isPublished: z.boolean().optional(),
    ownerReply: z
      .preprocess((value) => {
        if (value === undefined) return undefined;
        if (value === null) return null;
        if (typeof value === 'string') {
          const trimmed = value.trim();
          return trimmed.length === 0 ? null : trimmed;
        }
        return value;
      }, z.string().max(1500, 'La réponse ne doit pas dépasser 1500 caractères.').nullable().optional()),
  })
  .refine(
    (data) => data.isPublished !== undefined || data.ownerReply !== undefined,
    {
      message:
        'Fournissez un statut de publication ou une réponse à enregistrer.',
    }
  );

export type ModerateReviewInput = z.infer<typeof moderateReviewSchema>;

