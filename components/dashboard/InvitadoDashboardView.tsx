'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Award,
  BookOpen,
  Briefcase,
  GraduationCap,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { useInvitado } from '@/context/invitado-context';
import { InvitadoLockedButton } from '@/components/dashboard/InvitadoLockedAction';

interface InvitadoDashboardViewProps {
  bienvenidaImagen?: string;
  bienvenidaPlantilla?: string;
}

export function InvitadoDashboardView({
  bienvenidaImagen = 'https://img.magnific.com/foto-gratis/retrato-ingenieros-horas-trabajo-sitio-trabajo_23-2151589536.jpg?semt=ais_hybrid&w=740&q=80',
  bienvenidaPlantilla = '¡Hola, {nombre}, bienvenid@ a tu ruta de aprendizaje!',
}: InvitadoDashboardViewProps) {
  const { config, diplomados, cursos, creditosDiplomadosDisponibles, creditosCursosDisponibles } = useInvitado();

  const nombreMostrar = (config.nombresInvitado || 'Juan Carlos').trim().split(/\s+/)[0] || 'Invitado';
  const tituloBienvenida = bienvenidaPlantilla.replaceAll('{nombre}', nombreMostrar);

  return (
    <main className="min-h-screen overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-20 transition-colors duration-150">
      {/* Hero Section */}
      <section className="relative isolate overflow-hidden px-6 py-12 sm:px-10 lg:px-16 lg:py-16 border-b border-slate-800 bg-slate-950">
        <div
          className="absolute inset-0 -z-20 bg-cover bg-center bg-no-repeat opacity-100"
          style={{ backgroundImage: `url('${bienvenidaImagen}')` }}
        />
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-slate-950/85 via-slate-950/50 to-slate-950/90" />

        <div className="mx-auto max-w-6xl">
          <div className="max-w-3xl">
            <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-white sm:text-4xl lg:text-5xl drop-shadow-md [text-wrap:balance]">
              {tituloBienvenida}
            </h1>
            <p className="mt-3 text-sm sm:text-base text-slate-200/90 max-w-2xl leading-relaxed">
              Explora nuestros diplomados, cursos especializados y certificados en una sesión temporal de demostración.
            </p>
          </div>
        </div>
      </section>

      {/* Grid principal de programas */}
      <section className="mx-auto max-w-6xl px-6 sm:px-10 mt-8 grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Tarjeta Diplomados */}
        <article className="rounded-3xl bg-white dark:bg-slate-900 p-6 shadow-sm border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="grid size-11 place-items-center rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-900/50">
                  <GraduationCap className="size-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">Mis diplomados</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {diplomados.length} inscrito{diplomados.length === 1 ? '' : 's'} · {creditosDiplomadosDisponibles} crédito{creditosDiplomadosDisponibles === 1 ? '' : 's'} disponible{creditosDiplomadosDisponibles === 1 ? '' : 's'}
                  </p>
                </div>
              </div>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Elige tus diplomados de prueba para explorar la metodología y las primeras {config.clasesLiberadas} clase{config.clasesLiberadas === 1 ? '' : 's'} desde el módulo 1.
            </p>
          </div>
          <Link
            href="/dashboard/diplomados"
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition shadow-sm shadow-indigo-600/20"
          >
            Explorar diplomados <ArrowUpRight className="size-4" />
          </Link>
        </article>

        {/* Tarjeta Cursos */}
        <article className="rounded-3xl bg-white dark:bg-slate-900 p-6 shadow-sm border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="grid size-11 place-items-center rounded-2xl bg-cyan-50 dark:bg-cyan-950/60 text-cyan-600 dark:text-cyan-400 border border-cyan-100 dark:border-cyan-900/50">
                  <BookOpen className="size-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">Mis cursos</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {cursos.length} inscrito{cursos.length === 1 ? '' : 's'} · {creditosCursosDisponibles} crédito{creditosCursosDisponibles === 1 ? '' : 's'} disponible{creditosCursosDisponibles === 1 ? '' : 's'}
                  </p>
                </div>
              </div>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Revisa nuestros cursos y talleres especializados con acceso inicial a {config.clasesLiberadas} clase{config.clasesLiberadas === 1 ? '' : 's'} de demostración.
            </p>
          </div>
          <Link
            href="/dashboard/cursos"
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-bold transition shadow-sm shadow-cyan-600/20"
          >
            Explorar cursos <ArrowUpRight className="size-4" />
          </Link>
        </article>
      </section>

      {/* Fila inferior: Créditos / Pagos / Certificados / Bolsa de trabajo */}
      <section className="mx-auto max-w-6xl px-6 sm:px-10 mt-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Créditos de prueba */}
        <article className="rounded-3xl bg-white dark:bg-slate-900 p-6 shadow-sm border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <div className="grid size-10 place-items-center rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-900/50">
                <Sparkles className="size-5" />
              </div>
              <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                Créditos disponibles
              </h3>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center">
                <p className="text-2xl font-black text-indigo-600 dark:text-indigo-400 tabular-nums">
                  {creditosDiplomadosDisponibles}
                </p>
                <p className="text-[11px] font-semibold text-slate-500">Diplomados</p>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center">
                <p className="text-2xl font-black text-cyan-600 dark:text-cyan-400 tabular-nums">
                  {creditosCursosDisponibles}
                </p>
                <p className="text-[11px] font-semibold text-slate-500">Cursos</p>
              </div>
            </div>
          </div>
          <Link
            href="/dashboard/canjear"
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white text-xs font-bold transition"
          >
            Canjear programas de prueba <ArrowUpRight className="size-4" />
          </Link>
        </article>

        {/* Estado de cuenta / Mis pagos (visual sólido, enlace bloqueado sin exponer datos) */}
        <article className="rounded-3xl bg-white dark:bg-slate-900 p-6 shadow-sm border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <div className="grid size-10 place-items-center rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-900/50">
                <Wallet className="size-5" />
              </div>
              <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                Mis pagos
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Consulta el estado de cuenta, cuotas y comprobantes emitidos para tus programas matriculados.
            </p>
          </div>
          <InvitadoLockedButton className="inline-flex h-11 w-full justify-center items-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 text-xs font-bold transition shadow-sm shadow-emerald-600/20">
            Ver mis pagos <ArrowUpRight className="size-4" />
          </InvitadoLockedButton>
        </article>

        {/* Mis certificados y Bolsa de trabajo */}
        <div className="flex flex-col gap-4">
          <article className="rounded-3xl bg-white dark:bg-slate-900 p-5 shadow-sm border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="grid size-10 place-items-center rounded-xl bg-cyan-50 dark:bg-cyan-950/60 text-cyan-600 dark:text-cyan-400 border border-cyan-100 dark:border-cyan-900/50 shrink-0">
                <Award className="size-5" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Mis certificados</h3>
            </div>
            <Link
              href="/dashboard/certificados"
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-2xl bg-cyan-600 hover:bg-cyan-700 text-white font-bold px-4 text-xs shadow-sm shadow-cyan-600/20 transition"
            >
              Ver mis certificados <ArrowUpRight className="size-4" />
            </Link>
          </article>

          {/* Bolsa de trabajo: sólido visualmente, sin exponer URLs externas reales */}
          <article className="rounded-3xl bg-white dark:bg-slate-900 p-5 shadow-sm border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="grid size-10 place-items-center rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 border border-purple-100 dark:border-purple-900/50 shrink-0">
                <Briefcase className="size-5" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Bolsa de trabajo</h3>
            </div>
            <div className="space-y-2">
              <InvitadoLockedButton className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-2xl bg-purple-600 hover:bg-purple-700 text-white px-4 text-xs font-bold transition shadow-sm shadow-purple-600/20">
                Bolsa de trabajo regular <ArrowUpRight className="size-4" />
              </InvitadoLockedButton>
              <InvitadoLockedButton className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-2xl bg-purple-600 hover:bg-purple-700 text-white px-4 text-xs font-bold transition shadow-sm shadow-purple-600/20">
                Bolsa de trabajo exclusiva <ArrowUpRight className="size-4" />
              </InvitadoLockedButton>
            </div>
          </article>
        </div>
      </section>

      {/* Tarjeta Dreambuilder solo si está habilitada en la configuración del modo invitado */}
      {config.mostrarDreambuilder && (
        <section className="mx-auto max-w-6xl px-6 sm:px-10 mt-6">
          <article className="rounded-3xl bg-white dark:bg-slate-900 p-6 shadow-sm border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Dreambuilder</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Programa complementario de emprendimiento y gestión de negocios.
              </p>
            </div>
            <InvitadoLockedButton className="inline-flex h-10 items-center justify-center gap-2 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white px-5 text-xs font-bold transition shrink-0">
              Ir a Dreambuilder <ArrowUpRight className="size-4" />
            </InvitadoLockedButton>
          </article>
        </section>
      )}
    </main>
  );
}
