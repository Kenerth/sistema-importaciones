CREATE TABLE "adjunto" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"comprobante_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"nombre" text NOT NULL,
	"mime" text NOT NULL,
	"tamano" integer NOT NULL,
	"sha256" text NOT NULL,
	"clave_storage" text NOT NULL,
	"subido_por" uuid,
	"subido_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "adjunto_tipo_valido" CHECK ("adjunto"."tipo" in ('foto', 'pdf', 'excel')),
	CONSTRAINT "adjunto_tamano_no_negativo" CHECK ("adjunto"."tamano" >= 0)
);
--> statement-breakpoint
CREATE TABLE "ajuste_inventario" (
	"id" uuid PRIMARY KEY NOT NULL,
	"material_id" uuid NOT NULL,
	"fecha" timestamp with time zone NOT NULL,
	"cantidad_gramos" integer NOT NULL,
	"tipo" text NOT NULL,
	"nota" text,
	"usuario_id" uuid,
	"dispositivo_id" uuid,
	CONSTRAINT "ajuste_inventario_tipo_valido" CHECK ("ajuste_inventario"."tipo" in ('inicial'))
);
--> statement-breakpoint
CREATE TABLE "auditoria" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid,
	"accion" text NOT NULL,
	"entidad" text NOT NULL,
	"entidad_id" text NOT NULL,
	"antes" jsonb,
	"despues" jsonb,
	"cuando" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cambio" (
	"seq" bigserial PRIMARY KEY NOT NULL,
	"entidad" text NOT NULL,
	"entidad_id" text NOT NULL,
	"operacion" text NOT NULL,
	"payload" jsonb NOT NULL,
	"server_ts" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cambio_operacion_valida" CHECK ("cambio"."operacion" in ('upsert', 'delete'))
);
--> statement-breakpoint
CREATE TABLE "comprobante" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tipo" text NOT NULL,
	"origen" text NOT NULL,
	"serie" text NOT NULL,
	"numero" integer NOT NULL,
	"fecha" timestamp with time zone NOT NULL,
	"proveedor_id" uuid,
	"proveedor_nombre" text,
	"usuario_id" uuid,
	"dispositivo_id" uuid,
	"estado" text DEFAULT 'vigente' NOT NULL,
	"motivo_anulacion" text,
	"anulado_en" timestamp with time zone,
	"corrige_a" uuid,
	"reemplazada_por" uuid,
	"anticipo_aplicado_centavos" integer DEFAULT 0 NOT NULL,
	"total_centavos" integer NOT NULL,
	"observaciones" text,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "comprobante_serie_numero_unico" UNIQUE("serie","numero"),
	CONSTRAINT "comprobante_tipo_valido" CHECK ("comprobante"."tipo" in ('compra', 'venta')),
	CONSTRAINT "comprobante_origen_valido" CHECK ("comprobante"."origen" in ('empresa', 'sucursal')),
	CONSTRAINT "comprobante_serie_valida" CHECK ("comprobante"."serie" in ('C', 'T', 'V')),
	CONSTRAINT "comprobante_estado_valido" CHECK ("comprobante"."estado" in ('vigente', 'anulada')),
	CONSTRAINT "comprobante_total_no_negativo" CHECK ("comprobante"."total_centavos" >= 0),
	CONSTRAINT "comprobante_anticipo_en_rango" CHECK ("comprobante"."anticipo_aplicado_centavos" >= 0 and "comprobante"."anticipo_aplicado_centavos" <= "comprobante"."total_centavos"),
	CONSTRAINT "comprobante_anulacion_completa" CHECK ("comprobante"."estado" <> 'anulada' or ("comprobante"."motivo_anulacion" is not null and btrim("comprobante"."motivo_anulacion") <> '' and "comprobante"."anulado_en" is not null)),
	CONSTRAINT "comprobante_sucursal_aplica_entero" CHECK ("comprobante"."origen" <> 'sucursal' or ("comprobante"."proveedor_id" is not null and "comprobante"."anticipo_aplicado_centavos" = "comprobante"."total_centavos"))
);
--> statement-breakpoint
CREATE TABLE "comprobante_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"comprobante_id" uuid NOT NULL,
	"material_id" uuid NOT NULL,
	"nombre_material" text NOT NULL,
	"unidad" text NOT NULL,
	"precio_centavos" integer NOT NULL,
	"cantidad" integer NOT NULL,
	"subtotal_centavos" integer NOT NULL,
	"orden" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "comprobante_item_cantidad_no_negativa" CHECK ("comprobante_item"."cantidad" >= 0),
	CONSTRAINT "comprobante_item_precio_no_negativo" CHECK ("comprobante_item"."precio_centavos" >= 0),
	CONSTRAINT "comprobante_item_subtotal_coherente" CHECK ("comprobante_item"."subtotal_centavos" = "comprobante_item"."cantidad" * "comprobante_item"."precio_centavos")
);
--> statement-breakpoint
CREATE TABLE "comprobante_item_pesada" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"peso" integer NOT NULL,
	"tara" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "pesada_peso_no_negativo" CHECK ("comprobante_item_pesada"."peso" >= 0),
	CONSTRAINT "pesada_tara_no_negativa" CHECK ("comprobante_item_pesada"."tara" >= 0),
	CONSTRAINT "pesada_tara_menor_igual_peso" CHECK ("comprobante_item_pesada"."tara" <= "comprobante_item_pesada"."peso")
);
--> statement-breakpoint
CREATE TABLE "comprobante_pago" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"comprobante_id" uuid NOT NULL,
	"medio" text DEFAULT 'efectivo' NOT NULL,
	"monto_centavos" integer NOT NULL,
	CONSTRAINT "comprobante_pago_medio_valido" CHECK ("comprobante_pago"."medio" in ('efectivo')),
	CONSTRAINT "comprobante_pago_monto_no_negativo" CHECK ("comprobante_pago"."monto_centavos" >= 0)
);
--> statement-breakpoint
CREATE TABLE "dispositivo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	"tipo" text NOT NULL,
	"usuario_id" uuid,
	"ultima_sync" timestamp with time zone,
	CONSTRAINT "dispositivo_tipo_valido" CHECK ("dispositivo"."tipo" in ('escritorio', 'movil'))
);
--> statement-breakpoint
CREATE TABLE "material" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"codigo" text NOT NULL,
	"nombre" text NOT NULL,
	"unidad" text NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "material_codigo_unico" UNIQUE("codigo"),
	CONSTRAINT "material_nombre_unico" UNIQUE("nombre"),
	CONSTRAINT "material_unidad_valida" CHECK ("material"."unidad" in ('lb', 'kg'))
);
--> statement-breakpoint
CREATE TABLE "movimiento_anticipo" (
	"id" uuid PRIMARY KEY NOT NULL,
	"proveedor_id" uuid NOT NULL,
	"fecha" timestamp with time zone NOT NULL,
	"tipo" text NOT NULL,
	"monto_centavos" integer NOT NULL,
	"comprobante_id" uuid,
	"nota" text,
	"usuario_id" uuid,
	"dispositivo_id" uuid,
	CONSTRAINT "movimiento_anticipo_tipo_valido" CHECK ("movimiento_anticipo"."tipo" in ('entrega', 'aplicacion', 'reverso')),
	CONSTRAINT "movimiento_anticipo_monto_no_negativo" CHECK ("movimiento_anticipo"."monto_centavos" >= 0),
	CONSTRAINT "movimiento_anticipo_aplicacion_con_comprobante" CHECK ("movimiento_anticipo"."tipo" = 'entrega' or "movimiento_anticipo"."comprobante_id" is not null)
);
--> statement-breakpoint
CREATE TABLE "parametro" (
	"clave" text PRIMARY KEY NOT NULL,
	"valor" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "precio" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"material_id" uuid NOT NULL,
	"precio_centavos" integer NOT NULL,
	"vigente_desde" timestamp with time zone NOT NULL,
	"creado_por" uuid,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"motivo" text,
	CONSTRAINT "precio_no_negativo" CHECK ("precio"."precio_centavos" >= 0)
);
--> statement-breakpoint
CREATE TABLE "proveedor" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	"es_general" boolean DEFAULT false NOT NULL,
	"es_sucursal" boolean DEFAULT false NOT NULL,
	"telefono" text,
	"notas" text,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rango_numeracion" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"serie" text NOT NULL,
	"dispositivo_id" uuid NOT NULL,
	"desde" integer NOT NULL,
	"hasta" integer NOT NULL,
	"siguiente" integer NOT NULL,
	"reservado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rango_numeracion_serie_valida" CHECK ("rango_numeracion"."serie" in ('C', 'T', 'V')),
	CONSTRAINT "rango_numeracion_rango_valido" CHECK ("rango_numeracion"."desde" <= "rango_numeracion"."hasta"),
	CONSTRAINT "rango_numeracion_siguiente_valido" CHECK ("rango_numeracion"."siguiente" >= "rango_numeracion"."desde")
);
--> statement-breakpoint
CREATE TABLE "sucursal" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	"direccion" text,
	"telefono" text,
	"activo" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "usuario" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	"usuario" text NOT NULL,
	"email" text,
	"password_hash" text,
	"rol" text NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usuario_usuario_unico" UNIQUE("usuario"),
	CONSTRAINT "usuario_rol_valido" CHECK ("usuario"."rol" in ('operadora', 'jefe', 'admin'))
);
--> statement-breakpoint
ALTER TABLE "adjunto" ADD CONSTRAINT "adjunto_comprobante_id_comprobante_id_fk" FOREIGN KEY ("comprobante_id") REFERENCES "public"."comprobante"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "adjunto" ADD CONSTRAINT "adjunto_subido_por_usuario_id_fk" FOREIGN KEY ("subido_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ajuste_inventario" ADD CONSTRAINT "ajuste_inventario_material_id_material_id_fk" FOREIGN KEY ("material_id") REFERENCES "public"."material"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ajuste_inventario" ADD CONSTRAINT "ajuste_inventario_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ajuste_inventario" ADD CONSTRAINT "ajuste_inventario_dispositivo_id_dispositivo_id_fk" FOREIGN KEY ("dispositivo_id") REFERENCES "public"."dispositivo"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auditoria" ADD CONSTRAINT "auditoria_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comprobante" ADD CONSTRAINT "comprobante_proveedor_id_proveedor_id_fk" FOREIGN KEY ("proveedor_id") REFERENCES "public"."proveedor"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comprobante" ADD CONSTRAINT "comprobante_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comprobante" ADD CONSTRAINT "comprobante_dispositivo_id_dispositivo_id_fk" FOREIGN KEY ("dispositivo_id") REFERENCES "public"."dispositivo"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comprobante" ADD CONSTRAINT "comprobante_corrige_a_comprobante_id_fk" FOREIGN KEY ("corrige_a") REFERENCES "public"."comprobante"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comprobante" ADD CONSTRAINT "comprobante_reemplazada_por_comprobante_id_fk" FOREIGN KEY ("reemplazada_por") REFERENCES "public"."comprobante"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comprobante_item" ADD CONSTRAINT "comprobante_item_comprobante_id_comprobante_id_fk" FOREIGN KEY ("comprobante_id") REFERENCES "public"."comprobante"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comprobante_item" ADD CONSTRAINT "comprobante_item_material_id_material_id_fk" FOREIGN KEY ("material_id") REFERENCES "public"."material"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comprobante_item_pesada" ADD CONSTRAINT "comprobante_item_pesada_item_id_comprobante_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."comprobante_item"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comprobante_pago" ADD CONSTRAINT "comprobante_pago_comprobante_id_comprobante_id_fk" FOREIGN KEY ("comprobante_id") REFERENCES "public"."comprobante"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispositivo" ADD CONSTRAINT "dispositivo_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimiento_anticipo" ADD CONSTRAINT "movimiento_anticipo_proveedor_id_proveedor_id_fk" FOREIGN KEY ("proveedor_id") REFERENCES "public"."proveedor"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimiento_anticipo" ADD CONSTRAINT "movimiento_anticipo_comprobante_id_comprobante_id_fk" FOREIGN KEY ("comprobante_id") REFERENCES "public"."comprobante"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimiento_anticipo" ADD CONSTRAINT "movimiento_anticipo_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimiento_anticipo" ADD CONSTRAINT "movimiento_anticipo_dispositivo_id_dispositivo_id_fk" FOREIGN KEY ("dispositivo_id") REFERENCES "public"."dispositivo"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "precio" ADD CONSTRAINT "precio_cliente_id_proveedor_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."proveedor"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "precio" ADD CONSTRAINT "precio_material_id_material_id_fk" FOREIGN KEY ("material_id") REFERENCES "public"."material"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "precio" ADD CONSTRAINT "precio_creado_por_usuario_id_fk" FOREIGN KEY ("creado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rango_numeracion" ADD CONSTRAINT "rango_numeracion_dispositivo_id_dispositivo_id_fk" FOREIGN KEY ("dispositivo_id") REFERENCES "public"."dispositivo"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "adjunto_comprobante_idx" ON "adjunto" USING btree ("comprobante_id");--> statement-breakpoint
CREATE INDEX "ajuste_inventario_material_fecha_idx" ON "ajuste_inventario" USING btree ("material_id","fecha");--> statement-breakpoint
CREATE INDEX "auditoria_entidad_idx" ON "auditoria" USING btree ("entidad","entidad_id","cuando");--> statement-breakpoint
CREATE INDEX "cambio_entidad_idx" ON "cambio" USING btree ("entidad","entidad_id");--> statement-breakpoint
CREATE INDEX "comprobante_fecha_idx" ON "comprobante" USING btree ("fecha");--> statement-breakpoint
CREATE INDEX "comprobante_proveedor_idx" ON "comprobante" USING btree ("proveedor_id");--> statement-breakpoint
CREATE INDEX "comprobante_origen_estado_idx" ON "comprobante" USING btree ("origen","estado");--> statement-breakpoint
CREATE INDEX "comprobante_item_comprobante_idx" ON "comprobante_item" USING btree ("comprobante_id");--> statement-breakpoint
CREATE INDEX "comprobante_item_material_idx" ON "comprobante_item" USING btree ("material_id");--> statement-breakpoint
CREATE INDEX "comprobante_item_pesada_item_idx" ON "comprobante_item_pesada" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "comprobante_pago_comprobante_idx" ON "comprobante_pago" USING btree ("comprobante_id");--> statement-breakpoint
CREATE INDEX "movimiento_anticipo_proveedor_fecha_idx" ON "movimiento_anticipo" USING btree ("proveedor_id","fecha");--> statement-breakpoint
CREATE INDEX "precio_cliente_material_vigente_idx" ON "precio" USING btree ("cliente_id","material_id","vigente_desde" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "proveedor_un_solo_general" ON "proveedor" USING btree ("es_general") WHERE "proveedor"."es_general";--> statement-breakpoint
CREATE UNIQUE INDEX "proveedor_un_solo_sucursal" ON "proveedor" USING btree ("es_sucursal") WHERE "proveedor"."es_sucursal";--> statement-breakpoint
CREATE INDEX "rango_numeracion_serie_idx" ON "rango_numeracion" USING btree ("serie");