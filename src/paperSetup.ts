import paper from 'paper'

// Thumbnails build Paper.js items while React first renders, before the canvas has set Paper up.
// Without a project that throws and blanks the whole app, so give it an off-screen one at startup.
if (!paper.project) paper.setup(new paper.Size(1, 1))
