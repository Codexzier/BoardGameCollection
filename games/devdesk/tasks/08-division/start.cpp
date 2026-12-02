#include <iostream>
#include <stdexcept>

// Teilt a durch b. Bei b == 0 soll eine Ausnahme geworfen werden.
double teilen(double a, double b) {
    // TODO
    return a / b;
}

int main() {
    // TODO: teilen() aufrufen und Fehler abfangen
    std::cout << teilen(10, 0) << "\n";
    return 0;
}
