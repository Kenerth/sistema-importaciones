ALTER TABLE "comprobante_item" DROP CONSTRAINT "comprobante_item_subtotal_coherente";--> statement-breakpoint
ALTER TABLE "comprobante_item" ALTER COLUMN "cantidad" SET DATA TYPE numeric(12, 1);--> statement-breakpoint
ALTER TABLE "comprobante_item_pesada" ALTER COLUMN "peso" SET DATA TYPE numeric(12, 1);--> statement-breakpoint
ALTER TABLE "comprobante_item_pesada" ALTER COLUMN "tara" SET DATA TYPE numeric(12, 1);--> statement-breakpoint
ALTER TABLE "comprobante_item" ADD CONSTRAINT "comprobante_item_subtotal_coherente" CHECK ("comprobante_item"."subtotal_centavos" = round("comprobante_item"."cantidad" * "comprobante_item"."precio_centavos"));