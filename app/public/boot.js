// Runs before anything else: the glasses (and anyone who adds ?glasses) get the 600 by 600 view.
if (new URLSearchParams(location.search).has('glasses')) location.replace('glasses.html');
