#include <iostream>

// Gibt bei 0 einfach 0 zurück, kein throw und kein try/catch
double teilen(double a, double b) {
    if (b == 0) return 0;
    return a / b;
}

int main() {
    std::cout << teilen(10, 0) << "\n";
    return 0;
}
