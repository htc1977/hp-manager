#define _POSIX_C_SOURCE 200809L

#include <stdio.h>
#include <string.h>
#include <unistd.h>

/* Nur der Container-Start darf Root-Rechte holen. docker exec ist nie PID 1. */
static int started_as_container_init(void) {
  char path[64];
  char comm[32];
  FILE *file;
  pid_t parent;

  if (getpid() == 1) {
    return 1;
  }

  parent = getppid();
  if (snprintf(path, sizeof path, "/proc/%d/comm", (int)parent) >= (int)sizeof path) {
    return 0;
  }
  file = fopen(path, "r");
  if (file == NULL) {
    return 0;
  }
  if (fgets(comm, sizeof comm, file) == NULL) {
    fclose(file);
    return 0;
  }
  fclose(file);
  comm[strcspn(comm, "\n")] = '\0';
  return strcmp(comm, "docker-init") == 0 || strcmp(comm, "tini") == 0;
}

int main(void) {
  char *args[] = {"/opt/hp/entrypoint.sh", NULL};

  if (!started_as_container_init()) {
    fprintf(stderr, "Der Starthelfer läuft nur als Container-Einstieg.\n");
    return 1;
  }
  if (geteuid() != 0) {
    fprintf(stderr, "Der Start braucht Root-Rechte zum Einrichten der Datenverzeichnisse.\n");
    return 1;
  }
  if (setgid(0) != 0 || setuid(0) != 0) {
    perror("setuid");
    return 1;
  }
  execv(args[0], args);
  perror("entrypoint");
  return 1;
}
