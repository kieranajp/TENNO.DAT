<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { page } from '$app/stores';
	import { goto } from '$app/navigation';
	import { STAR_CHART_SYSTEMS, tauMasteryWindow, type StarChartSystem } from '@warframe-tracker/shared';
	import {
		getStarChartNodes,
		type StarChartProgress,
		type PlanetProgress,
		type NodeWithCompletion
	} from '$lib/api';

	const SYSTEM_IDS = STAR_CHART_SYSTEMS.map((s) => s.id) as StarChartSystem[];

	let progress: StarChartProgress | null = $state(null);
	let loading = $state(true);
	let steelPath = $state(false);
	let system: StarChartSystem = $state('origin');
	let filter: 'all' | 'incomplete' | 'completed' = $state('all');
	let masteryOnly = $state(false);
	let expandedPlanets = $state<Set<string>>(new Set());
	let now = $state(new Date());
	let clockTimer: ReturnType<typeof setInterval> | undefined;

	async function loadData() {
		loading = true;
		try {
			progress = await getStarChartNodes(steelPath);
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		const urlSystem = $page.url.searchParams.get('system');
		if (urlSystem && SYSTEM_IDS.includes(urlSystem as StarChartSystem)) {
			system = urlSystem as StarChartSystem;
		}
		loadData();
		clockTimer = setInterval(() => (now = new Date()), 30_000);
	});

	onDestroy(() => clearInterval(clockTimer));

	function selectSystem(id: StarChartSystem) {
		system = id;
		const url = new URL(window.location.href);
		url.searchParams.set('system', id);
		goto(url.toString(), { replaceState: true, noScroll: true });
	}

	function togglePlanet(planetName: string) {
		const newSet = new Set(expandedPlanets);
		if (newSet.has(planetName)) {
			newSet.delete(planetName);
		} else {
			newSet.add(planetName);
		}
		expandedPlanets = newSet;
	}

	function toggleMode() {
		steelPath = !steelPath;
		loadData();
	}

	function nodeVisible(node: NodeWithCompletion): boolean {
		if (masteryOnly && node.masteryXp === 0) return false;
		if (filter === 'incomplete') return !node.completed;
		if (filter === 'completed') return node.completed;
		return true;
	}

	let currentSystem = $derived(progress?.systems.find((s) => s.id === system) ?? null);
	let steelPathUnavailable = $derived(currentSystem ? !currentSystem.hasSteelPath : false);

	let filteredPlanets = $derived(
		currentSystem?.planets
			.map((planet) => ({ ...planet, nodes: planet.nodes.filter(nodeVisible) }))
			.filter((planet) => planet.nodes.length > 0) ?? []
	);
	let masteryPlanets = $derived(filteredPlanets.filter((p) => p.grantsMastery));
	let noMasteryPlanets = $derived(filteredPlanets.filter((p) => !p.grantsMastery));
	// Badging "NO MR" only means something when the system mixes both kinds
	let systemHasMastery = $derived(currentSystem?.planets.some((p) => p.grantsMastery) ?? false);

	let tauWindow = $derived(tauMasteryWindow(now));

	function formatDuration(ms: number): string {
		const totalMinutes = Math.max(1, Math.ceil(ms / 60_000));
		const hours = Math.floor(totalMinutes / 60);
		const minutes = totalMinutes % 60;
		return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
	}

	function getProgressPercent(planet: PlanetProgress): number {
		return planet.total > 0 ? (planet.completed / planet.total) * 100 : 0;
	}

	function nodeTypeLabel(node: NodeWithCompletion): string {
		if (node.nodeType === 'junction') return 'Junction';
		if (node.nodeType === 'railjack') return `Railjack ${node.missionType || ''}`.trim();
		return node.missionType || 'Mission';
	}
</script>

<!-- Filter Bar -->
<div class="filter-bar kim-panel mb-4">
	<div class="filter-bar-content system-bar">
		<div class="filter-tabs system-tabs" role="tablist" aria-label="Star chart system">
			{#each STAR_CHART_SYSTEMS as s}
				{@const sp = progress?.systems.find((p) => p.id === s.id)}
				<button
					class="filter-tab system-tab"
					class:active={system === s.id}
					role="tab"
					aria-selected={system === s.id}
					data-system={s.id}
					onclick={() => selectSystem(s.id)}
				>
					{s.label.toUpperCase()}
					{#if sp && sp.total > 0}
						<span class="system-count">{sp.completed}/{sp.total}</span>
					{/if}
				</button>
			{/each}
		</div>

		{#if progress}
			<div class="summary-stats" title="Mastery-granting nodes across all systems">
				<span class="stat-heading">STAR CHART MR</span>
				<span class="stat">
					<span class="stat-value">{progress.summary.completedXP.toLocaleString()}</span>
					<span class="stat-sep">/</span>
					<span class="stat-total">{progress.summary.totalXP.toLocaleString()}</span>
					<span class="stat-label">XP</span>
				</span>
				<span class="stat">
					<span class="stat-value">{progress.summary.completedNodes}</span>
					<span class="stat-sep">/</span>
					<span class="stat-total">{progress.summary.totalNodes}</span>
					<span class="stat-label">NODES</span>
				</span>
			</div>
		{/if}
	</div>

	<div class="filter-bar-content">
		<div class="filter-section">
			<div class="filter-tabs">
				<button
					class="filter-tab"
					class:active={filter === 'all'}
					onclick={() => filter = 'all'}
				>
					ALL
				</button>
				<button
					class="filter-tab"
					class:active={filter === 'incomplete'}
					onclick={() => filter = 'incomplete'}
				>
					INCOMPLETE
				</button>
				<button
					class="filter-tab"
					class:active={filter === 'completed'}
					onclick={() => filter = 'completed'}
				>
					COMPLETED
				</button>
			</div>

			<label class="checkbox-retro">
				<input type="checkbox" bind:checked={masteryOnly} />
				<span class="checkmark"></span>
				MASTERY ONLY
			</label>

			<div
				class="mode-toggle"
				class:disabled={steelPathUnavailable}
				title={steelPathUnavailable ? 'Railjack has no Steel Path' : undefined}
			>
				<span class="mode-label" class:active={!steelPath}>Normal</span>
				<button
					class="toggle-switch"
					aria-label="Toggle Steel Path"
					class:active={steelPath}
					disabled={steelPathUnavailable}
					onclick={toggleMode}
				>
					<span class="toggle-knob"></span>
				</button>
				<span class="mode-label" class:active={steelPath}>Steel Path</span>
			</div>
		</div>

	</div>
</div>

{#snippet planetCard(planet: PlanetProgress)}
	<div class="planet-card kim-panel" class:no-mastery={!planet.grantsMastery}>
		<!-- svelte-ignore a11y_click_events_have_key_events -->
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div class="planet-header" onclick={() => togglePlanet(planet.name)}>
			<div class="planet-title">
				<span class="material-icons expand-icon">
					{expandedPlanets.has(planet.name) ? 'expand_more' : 'chevron_right'}
				</span>
				<span class="planet-name">{planet.name.toUpperCase()}</span>
				{#if !planet.grantsMastery && systemHasMastery}
					<span class="no-mr-badge">NO MR</span>
				{/if}
			</div>
			<div class="planet-progress">
				<span class="progress-text">
					{planet.completed}/{planet.total}
				</span>
				<div class="progress-bar">
					<div
						class="progress-fill"
						class:complete={planet.completed === planet.total}
						style="width: {getProgressPercent(planet)}%"
					></div>
				</div>
			</div>
		</div>

		{#if planet.rotation === 'tau-alternating-2h'}
			<div class="rotation-strip" class:active={tauWindow.active}>
				<span class="material-icons">schedule</span>
				{#if tauWindow.active}
					MASTERY SET ACTIVE · {formatDuration(tauWindow.msRemaining)} left
				{:else}
					Mastery set in {formatDuration(tauWindow.msRemaining)}
				{/if}
			</div>
		{/if}

		{#if expandedPlanets.has(planet.name)}
			<div class="planet-nodes">
				{#each planet.nodes as node}
					<div class="node-row" class:completed={node.completed}>
						<div class="node-status">
							{#if node.nodeType === 'junction'}
								<span class="material-icons junction-icon">
									{node.completed ? 'star' : 'star_border'}
								</span>
							{:else}
								<span class="material-icons">
									{node.completed ? 'check_box' : 'check_box_outline_blank'}
								</span>
							{/if}
						</div>
						<div class="node-info">
							<span class="node-name">{node.name}</span>
							<span class="node-type">{nodeTypeLabel(node)}</span>
						</div>
						{#if planet.grantsMastery}
							<div class="node-xp" class:zero={node.masteryXp === 0}>
								{node.masteryXp > 0 ? `${node.masteryXp} XP` : 'NO MR'}
							</div>
						{/if}
					</div>
				{/each}
			</div>
		{/if}
	</div>
{/snippet}

{#if loading}
	<div class="loading-state">
		<div class="spinner"></div>
		<p>SCANNING STAR CHART...</p>
	</div>
{:else if steelPath && steelPathUnavailable}
	<div class="empty-state">
		<span class="material-icons">rocket_launch</span>
		<p>RAILJACK HAS NO STEEL PATH</p>
	</div>
{:else if filteredPlanets.length === 0}
	<div class="empty-state">
		<span class="material-icons">explore_off</span>
		<p>NO NODES MATCH YOUR FILTER</p>
	</div>
{:else}
	{#if currentSystem}
		<div class="system-subheader">
			<span class="system-name">{currentSystem.label.toUpperCase()}</span>
			<span class="system-stat">{currentSystem.completed}/{currentSystem.total} nodes</span>
			{#if currentSystem.xpTotal > 0}
				<span class="system-stat">
					{currentSystem.xpEarned.toLocaleString()} / {currentSystem.xpTotal.toLocaleString()} XP
				</span>
			{:else}
				<span class="system-stat">no mastery</span>
			{/if}
		</div>
	{/if}

	<div class="planets-list">
		{#each masteryPlanets as planet (planet.name)}
			{@render planetCard(planet)}
		{/each}

		{#if masteryPlanets.length > 0 && noMasteryPlanets.length > 0}
			<div class="no-mastery-divider"><span>NO MASTERY</span></div>
		{/if}

		{#each noMasteryPlanets as planet (planet.name)}
			{@render planetCard(planet)}
		{/each}
	</div>
{/if}

<style lang="sass">
	// Override shared filter-section gap for this page
	.filter-section
		gap: 1rem

	.mode-toggle
		display: flex
		align-items: center
		gap: 0.5rem
		font-family: $font-family-monospace
		font-size: $font-size-sm

	.mode-label
		color: $gray-500
		transition: color $transition-slow

		&.active
			color: $kim-accent
			font-weight: bold

	.toggle-switch
		width: 48px
		height: 24px
		background: $gray-300
		border: $border-width solid $kim-border
		border-radius: 12px
		position: relative
		cursor: pointer
		transition: all $transition-slow

		&.active
			background: $kim-accent
			border-color: $kim-accent-dark

		.toggle-knob
			position: absolute
			top: 2px
			left: 2px
			width: $icon-size-sm
			height: $icon-size-sm
			background: white
			border-radius: 50%
			transition: transform $transition-slow

		&.active .toggle-knob
			transform: translateX(24px)

	.summary-stats
		display: flex
		gap: 1.5rem

	.stat
		display: flex
		align-items: baseline
		gap: 0.25rem
		font-family: $font-family-monospace

	.stat-value
		color: $kim-accent
		font-weight: bold

	.stat-sep
		color: $gray-400

	.stat-total
		color: $gray-500

	.stat-label
		font-size: $font-size-xs
		color: $gray-400
		margin-left: 0.25rem

	.planets-list
		display: grid
		grid-template-columns: 1fr
		gap: 0.75rem
		align-items: start

		@media (min-width: 992px)
			grid-template-columns: repeat(2, 1fr)

	.planet-card
		overflow: hidden

	.planet-header
		display: flex
		justify-content: space-between
		align-items: center
		padding: 0.75rem 1rem
		cursor: pointer
		background: $gray-150
		border-bottom: 1px solid $gray-300
		transition: background $transition-base

		&:hover
			background: $gray-200

	.planet-title
		display: flex
		align-items: center
		gap: 0.5rem

	.expand-icon
		font-size: 1.25rem
		color: $kim-border

	.planet-name
		font-family: $font-family-monospace
		font-size: 1rem
		font-weight: bold
		color: $gray-700

	.planet-progress
		display: flex
		align-items: center
		gap: 0.75rem

	.progress-text
		font-family: $font-family-monospace
		font-size: $font-size-sm
		color: $kim-border
		min-width: 50px
		text-align: right

	.progress-bar
		width: 100px
		height: 12px
		background: $gray-200
		border: 1px solid $gray-400
		overflow: hidden

		@media (max-width: 640px)
			width: 60px

	.progress-fill
		height: 100%
		background: $kim-border
		transition: width 0.3s

		&.complete
			background: $success

	.planet-nodes
		background: white

	.node-row
		display: flex
		align-items: center
		gap: 0.75rem
		padding: 0.5rem 1rem
		border-bottom: 1px solid $gray-200
		transition: background $transition-base

		&:last-child
			border-bottom: none

		&:hover
			background: $gray-50

		&.completed
			opacity: 0.6

			&:hover
				opacity: 1

	.node-status
		flex-shrink: 0

		.material-icons
			font-size: 1.25rem
			color: $gray-400

		.junction-icon
			color: $warning

	.node-row.completed .node-status .material-icons
		color: $success

	.node-row.completed .node-status .junction-icon
		color: $warning

	.node-info
		flex: 1
		display: flex
		flex-direction: column
		min-width: 0

	.node-name
		font-family: $font-family-monospace
		font-size: $font-size-sm
		text-transform: uppercase
		white-space: nowrap
		overflow: hidden
		text-overflow: ellipsis

	.node-type
		font-size: $font-size-xs
		color: $gray-500
		text-transform: capitalize

	.node-xp
		font-family: $font-family-monospace
		font-size: $font-size-xs
		color: $kim-border
		flex-shrink: 0

		&.zero
			color: $gray-400

	// System tabs row
	.system-bar
		border-bottom: 1px solid $gray-300

	.system-tabs
		flex-wrap: wrap

	.system-tab
		display: inline-flex
		align-items: baseline
		gap: 0.4rem

	.system-count
		font-size: $font-size-xs
		opacity: 0.75

	.mode-toggle.disabled
		opacity: 0.4
		cursor: not-allowed

		.toggle-switch
			cursor: not-allowed

	.stat-heading
		font-family: $font-family-monospace
		font-size: $font-size-xs
		color: $gray-500
		letter-spacing: 0.05em
		align-self: center

	.system-subheader
		display: flex
		flex-wrap: wrap
		align-items: baseline
		gap: 0.75rem
		margin: 0 0 0.75rem 0.25rem
		font-family: $font-family-monospace

	.system-name
		font-weight: bold
		color: $gray-700

	.system-stat
		font-size: $font-size-sm
		color: $gray-500

		&::before
			content: '·'
			margin-right: 0.75rem
			color: $gray-400

	.no-mastery-divider
		grid-column: 1 / -1
		display: flex
		align-items: center
		gap: 0.75rem
		margin: 0.5rem 0 0
		font-family: $font-family-monospace
		font-size: $font-size-xs
		color: $gray-500
		letter-spacing: 0.1em

		&::before, &::after
			content: ''
			flex: 1
			border-top: 1px dashed $gray-400

	.planet-card.no-mastery
		.planet-header
			background: $gray-100

		.planet-name
			color: $gray-500

	.no-mr-badge
		font-family: $font-family-monospace
		font-size: $font-size-xs
		padding: 0 0.35rem
		border: 1px solid $gray-400
		color: $gray-500
		background: white

	.rotation-strip
		display: flex
		align-items: center
		gap: 0.4rem
		padding: 0.3rem 1rem
		font-family: $font-family-monospace
		font-size: $font-size-xs
		color: $gray-500
		background: $gray-50
		border-bottom: 1px solid $gray-300

		.material-icons
			font-size: 1rem

		&.active
			color: $kim-accent
			font-weight: bold
			background: $warning-bg

</style>
