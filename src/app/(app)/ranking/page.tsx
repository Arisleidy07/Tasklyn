"use client";

import React from "react";
import { useAuthStore } from "@/stores/authStore";
import { useTeamStore } from "@/stores/teamStore";
import Header from "@/components/layout/Header";
import TeamRanking from "@/components/teams/TeamRanking";

export default function RankingPage() {
  const user = useAuthStore((s) => s.user);
  const { teams, currentTeam } = useTeamStore();

  if (!user) return null;

  return (
    <>
      <Header
        title="Ranking de equipos"
        description="Productividad real de los miembros, calculada con las tareas de cada equipo"
        showMenuButton={true}
      />

      <div className="p-3 sm:p-4 md:p-8 max-w-[1200px] mx-auto pb-24 md:pb-8">
        <TeamRanking
          teams={teams}
          currentUserId={user.id}
          defaultTeamId={currentTeam?.id}
        />
      </div>
    </>
  );
}
