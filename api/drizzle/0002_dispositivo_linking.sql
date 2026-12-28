ALTER TABLE "dispositivo" ADD COLUMN "codigo_vinculacion" text;--> statement-breakpoint
CREATE UNIQUE INDEX "dispositivo_codigo_vinculacion_unico" ON "dispositivo" USING btree ("codigo_vinculacion");